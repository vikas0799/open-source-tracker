import roster from '../../data/students.json';
import type { Db } from './db';

interface RosterEntry {
  github_username: string;
  /** Optional: the first sync takes a missing name from the student's GitHub profile. */
  name?: string;
}

/**
 * Adds the students from data/students.json and queues their first sync. Each username is taken from the file
 * once, so a student deleted in the app stays deleted.
 */
export async function importRoster(
  db: { query: Db['query']; transaction<T>(run: (tx: Db) => Promise<T>): Promise<T> }, students: RosterEntry[] = roster,
) {
  const taken = new Set((await db.query('SELECT username FROM roster_imports')).map(row => row.username));
  const added = students.filter(student => !taken.has(student.github_username.toLowerCase()));
  if (!added.length) return;
  await db.transaction(async tx => {
    // When several instances start at once, each username goes to the one that records it first.
    const claimed = await tx.query(
      `INSERT INTO roster_imports (username) SELECT DISTINCT lower(name) FROM unnest($1::text[]) AS name
       ON CONFLICT DO NOTHING RETURNING username`, [added.map(student => student.github_username)]);
    await tx.query(
      `WITH added AS (
         INSERT INTO students (github_username, display_name, profile_url, is_active, created_at, updated_at)
         SELECT r.github_username, r.name, 'https://github.com/' || r.github_username, TRUE, $2::timestamp, $2::timestamp
         FROM jsonb_to_recordset($1::jsonb) AS r(github_username text, name text)
         WHERE lower(r.github_username) = ANY($3::text[])
           AND NOT EXISTS (SELECT 1 FROM students s WHERE lower(s.github_username) = lower(r.github_username))
         ORDER BY lower(coalesce(r.name, r.github_username)) RETURNING id
       )
       INSERT INTO sync_jobs (student_id, job_type, priority, status, attempts, available_at, created_at)
       SELECT id, 'full_sync', 2, 'pending', 0, $2::timestamp, $2::timestamp FROM added ORDER BY id`,
      [JSON.stringify(added), new Date().toISOString(), claimed.map(row => row.username)]);
  });
}
