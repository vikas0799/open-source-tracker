import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { db, now, type Db } from './db';
import { GitHubAuthError, GitHubClient, GitHubRateLimitError, OutOfTimeError, sleep } from './github';
import { refreshStars } from './stars';
import { syncStudent } from './sync';

/**
 * Sync jobs live in the database and run inside short-lived functions, after the response is sent. A function
 * claims one job at a time under a lease. If it stops early, the lease expires and another run takes over.
 */

/** Routes that start the worker set `maxDuration = 300`. This leaves time to record the outcome. */
export const WORK_MS = 270_000;
const LEASE_MS = 6 * 60_000; // longer than any function can run
const MIN_JOB_MS = 20_000;
const MAX_IDLE_MS = 75_000;
const MAX_WORKERS = 2;
const MAX_ATTEMPTS = 3;
const MANUAL = 10;

/** Queues a sync for one student, or raises the priority of the one already waiting. */
export async function enqueueOne(tx: Db, studentId: number, full: boolean): Promise<number> {
  // The caller holds the student's row lock, or has just inserted the row.
  const [job] = await tx.query(
    `SELECT id, status FROM sync_jobs WHERE student_id = $1 AND status IN ('pending', 'running')
     ORDER BY id LIMIT 1 FOR UPDATE`, [studentId]);
  if (job?.status === 'pending') {
    await tx.query(
      `UPDATE sync_jobs SET priority = $2, job_type = CASE WHEN $3 THEN 'full_sync' ELSE job_type END WHERE id = $1`,
      [job.id, MANUAL, full]);
  }
  if (job) return job.id;
  const [created] = await tx.query(
    `INSERT INTO sync_jobs (student_id, job_type, priority, status, attempts, available_at, created_at)
     VALUES ($1, $2, $3, 'pending', 0, $4, $4) RETURNING id`,
    [studentId, full ? 'full_sync' : 'incremental_sync', MANUAL, now()]);
  return created.id;
}

/** Queues active students without a job. With a cutoff, only those last synced before it. */
export async function enqueueStudents({ cutoff, full = false, priority = 0 }: {
  cutoff?: string; full?: boolean; priority?: number;
}) {
  const jobs = await db.query(
    `WITH due AS (
       SELECT id, last_synced_at FROM students s
       WHERE is_active AND ($1::timestamp IS NULL OR last_synced_at IS NULL OR last_synced_at < $1::timestamp)
         AND NOT EXISTS (SELECT 1 FROM sync_jobs j WHERE j.student_id = s.id AND j.status IN ('pending', 'running'))
       ORDER BY id FOR UPDATE SKIP LOCKED
     )
     INSERT INTO sync_jobs (student_id, job_type, priority, status, attempts, available_at, created_at)
     SELECT id, CASE WHEN $2::boolean OR last_synced_at IS NULL THEN 'full_sync' ELSE 'incremental_sync' END,
       CASE WHEN $3::int > 0 THEN $3::int WHEN last_synced_at IS NULL THEN 2 ELSE 0 END, 'pending', 0,
       $4::timestamp, $4::timestamp
     FROM due ORDER BY last_synced_at NULLS FIRST, id
     ON CONFLICT DO NOTHING RETURNING id`, [cutoff ?? null, full, priority, now()]);
  return jobs.length;
}

interface Job {
  id: number;
  student_id: number;
  job_type: string;
  priority: number;
  attempts: number;
}

/** Takes the next available job, including one whose previous function stopped before finishing it. */
export async function claimJob(worker: string): Promise<Job | undefined> {
  const time = now();
  await db.query(
    `UPDATE sync_jobs SET status = 'failed', completed_at = $1, locked_by = NULL, locked_until = NULL,
       last_error = 'Interrupted ${MAX_ATTEMPTS} times.'
     WHERE status = 'running' AND locked_until < $1 AND attempts >= ${MAX_ATTEMPTS}`, [time]);
  const [job] = await db.query<Job>(
    `UPDATE sync_jobs SET status = 'running', locked_by = $2, locked_until = $3, attempts = attempts + 1
     WHERE id = (
       SELECT id FROM sync_jobs j
       WHERE (status = 'pending' AND available_at <= $1 OR status = 'running' AND locked_until < $1)
         AND NOT EXISTS (SELECT 1 FROM sync_jobs other WHERE other.student_id = j.student_id
           AND other.id <> j.id AND other.status = 'running' AND other.locked_until >= $1)
       ORDER BY priority DESC, available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
     ) AND (SELECT count(*) FROM sync_jobs WHERE status = 'running' AND locked_until >= $1) < ${MAX_WORKERS}
     RETURNING id, student_id, job_type, priority, attempts`,
    [time, worker, now(LEASE_MS)]);
  return job;
}

/** Records an outcome, unless the lease expired and another function owns the job by now. */
async function finish(job: Job, worker: string, change: {
  status: 'pending' | 'completed' | 'partial' | 'failed'; error?: string; availableAt?: string; attempts?: number;
}) {
  await db.query(
    `UPDATE sync_jobs SET status = $3::text, last_error = $4, available_at = coalesce($5::timestamp, available_at),
       attempts = $6, completed_at = CASE WHEN $3::text = 'pending' THEN NULL ELSE $7::timestamp END,
       locked_by = NULL, locked_until = NULL
     WHERE id = $1 AND locked_by = $2 AND status = 'running'`,
    [job.id, worker, change.status, change.error ?? null, change.availableAt ?? null, change.attempts ?? job.attempts, now()]);
}

/** Runs one job. Returns whether GitHub still accepts requests, so that the next one can start. */
async function runJob(job: Job, worker: string, client: GitHubClient, deadline: number) {
  const startedLate = Date.now() + WORK_MS / 2 > deadline;
  try {
    const result = await syncStudent(job.student_id, client, job.job_type === 'full_sync');
    await finish(job, worker, { status: result.status === 'SUCCESS' ? 'completed' : 'partial' });
    return true;
  } catch (error) {
    if (error instanceof GitHubAuthError) {
      await finish(job, worker, { status: 'failed', error: GitHubAuthError.code });
      return false;
    }
    if (error instanceof GitHubRateLimitError) {
      // Waiting for GitHub is not a failed attempt.
      const availableAt = error.resetAt ? new Date(error.resetAt).toISOString() : now(120_000);
      await finish(job, worker, { status: 'pending', error: error.message, availableAt, attempts: job.attempts - 1 });
      return false;
    }
    const message = (error as Error).message;
    const outOfTime = error instanceof OutOfTimeError;
    if (outOfTime) console.warn(`Sync job ${job.id} postponed: ${message}`);
    else console.error(`Sync job ${job.id} failed:`, error);
    // A teacher waiting for a manual sync should see the failure instead of a silent retry.
    if (job.attempts >= MAX_ATTEMPTS || (job.priority >= MANUAL && !outOfTime)) {
      await finish(job, worker, { status: 'failed', error: message });
    } else {
      // A job that began near the end of a run never had a fair chance, so it keeps its attempt.
      const attempts = outOfTime && startedLate ? job.attempts - 1 : job.attempts;
      const delay = outOfTime ? 0 : 2 ** job.attempts * 60_000;
      await finish(job, worker, { status: 'pending', error: message, availableAt: now(delay), attempts });
    }
    return true;
  }
}

/** Works through the queue until it is empty, GitHub refuses requests, or time runs out. */
export async function runWorker(deadline: number) {
  const worker = randomUUID();
  const client = new GitHubClient(deadline);
  let processed = 0;
  let accepted = true;
  while (accepted && Date.now() + MIN_JOB_MS < deadline) {
    const job = await claimJob(worker);
    if (job) {
      accepted = await runJob(job, worker, client, deadline);
      processed++;
      continue;
    }
    // Nothing to claim. A job may become available shortly, for example after a rate limit.
    const [next] = await db.query("SELECT min(available_at) AS at FROM sync_jobs WHERE status = 'pending'");
    const wait = next.at ? Date.parse(next.at) - Date.now() : 0;
    if (wait <= 0 || wait > MAX_IDLE_MS || Date.now() + wait + MIN_JOB_MS >= deadline) break;
    await sleep(wait + 100);
  }
  if (processed && accepted && client.authenticated) await refreshStars(client, deadline);
  return { processed, accepted };
}

/** Starts working through the queue once the current response has been sent. */
export function startWorker(startedAt: number) {
  after(async () => {
    try {
      await runWorker(startedAt + WORK_MS);
    } catch (error) {
      console.error('Sync worker stopped:', error);
    }
  });
}

/** Whether the queue still holds work that could start now. */
export async function hasReadyJobs() {
  const [row] = await db.query(
    `SELECT EXISTS (SELECT 1 FROM sync_jobs WHERE status = 'pending' AND available_at <= $1
       OR status = 'running' AND locked_until < $1) AS ready`, [now()]);
  return row.ready as boolean;
}
