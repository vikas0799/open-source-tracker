import { beforeEach, expect, it } from 'vitest';
import { connectionString, db, now } from '../db';
import { migrate } from '../schema';
import { addPullRequest, addStudent, reset } from './helpers';

beforeEach(reset);

it('starts with one global scope and can run again', async () => {
  await db.query('DELETE FROM schema_version');
  await migrate(db);
  expect(await db.query('SELECT scope_type, scope_value, is_active FROM tracking_scopes'))
    .toEqual([{ scope_type: 'global', scope_value: '*', is_active: true }]);
});

it('upgrades a database from the first Python version', async () => {
  // That version allowed one completed job per student, which blocked every later sync.
  await db.query('DROP INDEX uq_sync_job_active');
  await db.query('DROP TABLE repository_stats');
  await db.query('ALTER TABLE sync_jobs ADD CONSTRAINT uq_sync_job_student_type_status UNIQUE (student_id, job_type, status)');
  await db.query('DROP TABLE schema_version');
  const student = await addStudent('alice');
  await addPullRequest(student.id);
  await migrate(db);

  const job = `INSERT INTO sync_jobs (student_id, job_type, priority, status, attempts, available_at, created_at)
    VALUES ($1, 'full_sync', 0, $2, 0, $3, $3)`;
  for (const status of ['completed', 'completed', 'pending']) await db.query(job, [student.id, status, now()]);
  await expect(db.query(job, [student.id, 'pending', now()])).rejects.toThrow(/uq_sync_job_active/);
  expect(await db.query('SELECT count(*) AS total FROM pull_requests')).toEqual([{ total: 1 }]);
  expect(await db.query('SELECT * FROM repository_stats')).toEqual([]);
});

it('returns numbers as numbers and times marked as UTC', async () => {
  expect(await db.query("SELECT 5000000001::bigint AS id, sum(2) AS sum, TIMESTAMP '2026-12-28 10:00:00.5' AS at"))
    .toEqual([{ id: 5000000001, sum: 2, at: '2026-12-28T10:00:00.5Z' }]);
});

it.each([
  ['postgres://u:p%40x@ep.neon.tech/db', 'postgresql://u:p%40x@ep.neon.tech/db?sslmode=verify-full'],
  ['postgresql+psycopg2://u:p@ep.neon.tech/db?sslmode=require', 'postgresql://u:p@ep.neon.tech/db?sslmode=verify-full'],
  ['postgresql://u@localhost:5432/db', 'postgresql://u@localhost:5432/db'],
  ['postgresql://u:p@host/db?sslmode=no-verify', 'postgresql://u:p@host/db?sslmode=no-verify'],
])('accepts the connection string %s', (raw, expected) => {
  expect(connectionString(raw)).toBe(expected);
});

it('rejects an unusable connection string without repeating the password', () => {
  for (const raw of ['sqlite:///./opentrack.db', 'user:secret@host']) {
    let message = '';
    try { connectionString(raw); } catch (error) { message = (error as Error).message; }
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('secret');
  }
});
