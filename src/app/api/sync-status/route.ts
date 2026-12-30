import { config } from '@/server/config';
import { db, now } from '@/server/db';
import { route } from '@/server/http';
import { hasReadyJobs, startWorker } from '@/server/queue';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Also resumes waiting syncs, so an open Students page works through the queue without the daily schedule. */
export const GET = route(async () => {
  const startedAt = Date.now();
  if (await hasReadyJobs()) startWorker(startedAt);
  const [counts, running, [last]] = await Promise.all([
    db.query('SELECT status, count(*) AS total FROM sync_jobs GROUP BY status'),
    db.query("SELECT student_id FROM sync_jobs WHERE status = 'running' AND locked_until >= $1 ORDER BY id", [now()]),
    db.query('SELECT * FROM sync_logs ORDER BY started_at DESC, id DESC LIMIT 1'),
  ]);
  const count = (status: string) => counts.find(row => row.status === status)?.total ?? 0;
  return {
    is_syncing: running.length > 0,
    active_students_syncing: running.map(row => row.student_id),
    auto_sync: { enabled: config.cronSecret !== '', interval_minutes: config.syncIntervalMinutes },
    queue: { pending: count('pending'), running: count('running'), failed: count('failed') },
    last_sync: last ? {
      id: last.id, status: last.status, started_at: last.started_at, finished_at: last.finished_at,
      new_prs: last.new_pr_count, updated_prs: last.updated_pr_count, is_complete: last.is_complete,
    } : null,
  };
});
