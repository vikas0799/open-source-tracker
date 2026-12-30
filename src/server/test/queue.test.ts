import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, now, type Row } from '../db';
import { claimJob, enqueueOne, enqueueStudents, runWorker, WORK_MS } from '../queue';
import { addPullRequest, addStudent, failure, HOUR, insert, mockGitHub, rateLimited, reset, searchItem } from './helpers';

beforeEach(reset);

const jobs = () => db.query('SELECT * FROM sync_jobs ORDER BY id');
const work = (ms = WORK_MS) => runWorker(Date.now() + ms);
const addJob = (student: Row, changes: Row = {}) => insert('sync_jobs', {
  student_id: student.id, job_type: 'incremental_sync', priority: 0, status: 'pending', attempts: 0,
  available_at: now(), created_at: now(), ...changes,
});

describe('queueing', () => {
  it('keeps one active job per student and raises its priority', async () => {
    const student = await addStudent('alice');
    expect(await enqueueStudents({})).toBe(1);
    expect(await enqueueStudents({})).toBe(0);
    const id = await db.transaction(tx => enqueueOne(tx, student.id, true));
    expect(await jobs()).toMatchObject([{ id, priority: 10, job_type: 'full_sync', status: 'pending' }]);
  });

  it('selects active students who are due, new ones first', async () => {
    await addStudent('recent');
    await addStudent('archived', { is_active: false, last_synced_at: null });
    const due = await addStudent('due', { last_synced_at: now(-5 * HOUR) });
    const fresh = await addStudent('new', { last_synced_at: null });
    expect(await enqueueStudents({ cutoff: now(-4 * HOUR) })).toBe(2);
    const queued = await jobs();
    expect(queued.find(job => job.student_id === due.id)).toMatchObject({ job_type: 'incremental_sync', priority: 0 });
    expect(queued.find(job => job.student_id === fresh.id)).toMatchObject({ job_type: 'full_sync', priority: 2 });
    expect((await claimJob('worker'))!.student_id).toBe(fresh.id);
  });

  it('allows a new job after an earlier one finished', async () => {
    const student = await addStudent('alice');
    mockGitHub();
    for (let round = 0; round < 2; round++) {
      await db.transaction(tx => enqueueOne(tx, student.id, false));
      await work();
    }
    expect((await jobs()).map(job => job.status)).toEqual(['completed', 'completed']);
  });
});

describe('claiming', () => {
  it('runs at most two workers and never the same student twice', async () => {
    const [a, b, c] = await Promise.all(['a', 'b', 'c'].map(name => addStudent(name)));
    await addJob(a, { priority: 5 });
    await addJob(a, { job_type: 'full_sync', priority: 4 });
    await addJob(b);
    await addJob(c);
    expect((await claimJob('one'))!.student_id).toBe(a.id);
    expect((await claimJob('two'))!.student_id).toBe(b.id);
    expect(await claimJob('three')).toBeUndefined();
  });

  it('takes over a job whose function stopped, up to three times', async () => {
    const student = await addStudent('alice');
    await addJob(student, { status: 'running', attempts: 1, locked_by: 'dead', locked_until: now(-1000) });
    expect(await claimJob('next')).toMatchObject({ attempts: 2 });
    expect(await claimJob('other')).toBeUndefined(); // the new lease is still valid
    await db.query('UPDATE sync_jobs SET attempts = 3, locked_until = $1', [now(-1000)]);
    expect(await claimJob('last')).toBeUndefined();
    expect(await jobs()).toMatchObject([{ status: 'failed', last_error: 'Interrupted 3 times.', locked_by: null }]);
  });
});

describe('running', () => {
  it('works through the queue, then refreshes star counts', async () => {
    const [a] = await Promise.all(['alice', 'bob'].map(name => addStudent(name)));
    await addPullRequest(a.id, { pr_number: 900, repository_owner: 'Acme' });
    await enqueueStudents({});
    mockGitHub({ other: () => ({ private: false, full_name: 'acme/app', stargazers_count: 640 }) });
    expect(await work()).toEqual({ processed: 2, accepted: true });
    expect((await jobs()).map(job => job.status)).toEqual(['completed', 'completed']);
    expect(await db.query('SELECT full_name, stars FROM repository_stats')).toEqual([{ full_name: 'acme/app', stars: 640 }]);
  });

  it('stops at a rejected token and keeps the other jobs', async () => {
    await Promise.all(['alice', 'bob'].map(name => addStudent(name)));
    await enqueueStudents({});
    const requests = mockGitHub({ search: () => failure(401) });
    expect(await work()).toEqual({ processed: 1, accepted: false });
    expect(requests).toHaveLength(1);
    expect((await jobs()).map(({ status, last_error, attempts }) => [status, last_error, attempts]).sort())
      .toEqual([['failed', 'github_auth_failed', 1], ['pending', null, 0]]);
  });

  it('postpones a long rate limit without using up an attempt', async () => {
    await addStudent('alice');
    await enqueueStudents({});
    mockGitHub({ search: () => rateLimited(1800) });
    expect(await work()).toEqual({ processed: 1, accepted: false });
    const [job] = await jobs();
    expect(job).toMatchObject({ status: 'pending', attempts: 0, locked_by: null });
    expect(Date.parse(job.available_at) - Date.now()).toBeGreaterThan(1_700_000);
  });

  it('fails a manual sync at once, but retries a scheduled one three times', async () => {
    const student = await addStudent('alice');
    mockGitHub({ search: () => failure(422) });
    await db.transaction(tx => enqueueOne(tx, student.id, false));
    await work();
    expect(await jobs()).toMatchObject([{ status: 'failed' }]);

    await db.query('DELETE FROM sync_jobs');
    await enqueueStudents({});
    for (const status of ['pending', 'pending', 'failed']) {
      await db.query('UPDATE sync_jobs SET available_at = $1', [now(-1000)]);
      await work();
      expect(await jobs()).toMatchObject([{ status }]);
    }
  });

  it('postpones a sync that runs out of time, and lets the next run continue', async () => {
    const student = await addStudent('alice', { last_synced_at: null });
    await db.transaction(tx => enqueueOne(tx, student.id, true));
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    // Every page is full, so there is always another one to read, and each takes ten seconds.
    mockGitHub({ search: () => {
      vi.setSystemTime(Date.now() + 10_000);
      return { total_count: 1000, items: Array.from({ length: 100 }, (_, i) => searchItem(i + 1)) };
    } });
    // `accepted` stays true: GitHub is fine, so the scheduled run must hand over to the next one.
    expect(await work(45_000)).toEqual({ processed: 1, accepted: true });
    expect(await jobs()).toMatchObject([{ status: 'pending', attempts: 0, last_error: expect.stringContaining('ran out of time') }]);
  });

  it('does nothing without enough time left', async () => {
    await addStudent('alice');
    await enqueueStudents({});
    expect(await work(1000)).toEqual({ processed: 0, accepted: true });
    expect(vi.isMockFunction(fetch)).toBe(false);
  });
});
