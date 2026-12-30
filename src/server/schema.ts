import type { Db } from './db';

/** Raise this when adding statements below. Every statement must be safe to run again. */
const VERSION = 4;

// Names match the tables of the earlier Python version, so an existing database keeps working.
// That version set defaults in application code, so inserts must always provide every NOT NULL column.
const statements = [
  `CREATE TABLE IF NOT EXISTS students (
    id SERIAL PRIMARY KEY,
    github_username VARCHAR(100) NOT NULL,
    github_user_id BIGINT,
    display_name VARCHAR(150),
    profile_url VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    last_synced_at TIMESTAMP
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS ix_students_github_username ON students (github_username)',
  'CREATE UNIQUE INDEX IF NOT EXISTS ix_students_github_user_id ON students (github_user_id)',
  'CREATE INDEX IF NOT EXISTS ix_students_active_created ON students (is_active, created_at DESC)',

  `CREATE TABLE IF NOT EXISTS tracking_scopes (
    id SERIAL PRIMARY KEY,
    scope_type VARCHAR(30) NOT NULL,
    scope_value VARCHAR(255) NOT NULL,
    display_name VARCHAR(255),
    url VARCHAR(255),
    is_active BOOLEAN NOT NULL,
    created_at TIMESTAMP NOT NULL
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS ix_tracking_scopes_scope_value ON tracking_scopes (scope_value)',

  `CREATE TABLE IF NOT EXISTS pull_requests (
    id SERIAL PRIMARY KEY,
    github_id BIGINT NOT NULL,
    github_node_id VARCHAR(100) NOT NULL,
    student_id INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    repository_full_name VARCHAR(255) NOT NULL,
    repository_owner VARCHAR(150) NOT NULL,
    repository_name VARCHAR(150) NOT NULL,
    organization_name VARCHAR(150),
    pr_number INTEGER NOT NULL,
    title VARCHAR(500) NOT NULL,
    html_url VARCHAR(500) NOT NULL,
    state VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL,
    is_draft BOOLEAN NOT NULL,
    author_username VARCHAR(100) NOT NULL,
    author_github_id BIGINT,
    created_at_github TIMESTAMP NOT NULL,
    updated_at_github TIMESTAMP,
    closed_at TIMESTAMP,
    merged_at TIMESTAMP,
    merged_by VARCHAR(100),
    base_branch VARCHAR(150),
    head_branch VARCHAR(150),
    commits INTEGER NOT NULL,
    additions INTEGER NOT NULL,
    deletions INTEGER NOT NULL,
    changed_files INTEGER NOT NULL,
    comments INTEGER NOT NULL,
    review_comments INTEGER NOT NULL,
    last_checked_at TIMESTAMP NOT NULL,
    CONSTRAINT uq_repo_pr_number UNIQUE (repository_full_name, pr_number)
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS ix_pull_requests_github_id ON pull_requests (github_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS ix_pull_requests_github_node_id ON pull_requests (github_node_id)',
  'CREATE INDEX IF NOT EXISTS ix_pull_requests_created_at_github ON pull_requests (created_at_github)',
  'CREATE INDEX IF NOT EXISTS ix_pull_requests_merged_at ON pull_requests (merged_at)',
  'CREATE INDEX IF NOT EXISTS ix_pr_student_created_id ON pull_requests (student_id, created_at_github, id)',
  'CREATE INDEX IF NOT EXISTS ix_pr_student_status ON pull_requests (student_id, status)',

  `CREATE TABLE IF NOT EXISTS repository_stats (
    full_name VARCHAR(255) PRIMARY KEY,
    stars INTEGER,
    checked_at TIMESTAMP NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS sync_logs (
    id SERIAL PRIMARY KEY,
    student_id INTEGER REFERENCES students (id) ON DELETE CASCADE,
    scope_id INTEGER REFERENCES tracking_scopes (id) ON DELETE SET NULL,
    started_at TIMESTAMP NOT NULL,
    finished_at TIMESTAMP,
    status VARCHAR(30) NOT NULL,
    discovered_count INTEGER NOT NULL,
    new_pr_count INTEGER NOT NULL,
    updated_pr_count INTEGER NOT NULL,
    error_message TEXT,
    is_complete BOOLEAN NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS ix_sync_logs_student_started ON sync_logs (student_id, started_at)',
  'CREATE INDEX IF NOT EXISTS ix_sync_logs_started_at ON sync_logs (started_at)',

  `CREATE TABLE IF NOT EXISTS sync_jobs (
    id SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    job_type VARCHAR(30) NOT NULL,
    priority INTEGER NOT NULL,
    status VARCHAR(20) NOT NULL,
    attempts INTEGER NOT NULL,
    last_error TEXT,
    available_at TIMESTAMP NOT NULL,
    locked_until TIMESTAMP,
    locked_by VARCHAR(100),
    created_at TIMESTAMP NOT NULL,
    completed_at TIMESTAMP
  )`,
  // The first Python version allowed only one completed job per student.
  'ALTER TABLE sync_jobs DROP CONSTRAINT IF EXISTS uq_sync_job_student_type_status',
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_sync_job_active ON sync_jobs (student_id, job_type)
    WHERE status IN ('pending', 'running')`,
  'CREATE INDEX IF NOT EXISTS ix_sync_jobs_status_priority ON sync_jobs (status, priority, available_at)',

  // Usernames already taken from data/students.json.
  'CREATE TABLE IF NOT EXISTS roster_imports (username VARCHAR(100) PRIMARY KEY)',

  // The class list behind the leaderboards. It holds real names, so it is imported and never part of the code.
  `CREATE TABLE IF NOT EXISTS class_members (
    id SERIAL PRIMARY KEY,
    batch INTEGER NOT NULL,
    uid VARCHAR(30) NOT NULL,
    name VARCHAR(150) NOT NULL,
    campus VARCHAR(60),
    github VARCHAR(100),
    portfolio VARCHAR(500),
    codeforces VARCHAR(100),
    codeforces_found BOOLEAN,
    codeforces_rating INTEGER,
    codeforces_max_rating INTEGER,
    codeforces_title VARCHAR(50),
    codeforces_solved INTEGER,
    codeforces_seen_at TIMESTAMP,
    codeforces_recount BOOLEAN,
    codeforces_checked_at TIMESTAMP,
    leetcode VARCHAR(100),
    leetcode_found BOOLEAN,
    leetcode_easy INTEGER,
    leetcode_medium INTEGER,
    leetcode_hard INTEGER,
    leetcode_rating INTEGER,
    leetcode_rank INTEGER,
    leetcode_checked_at TIMESTAMP,
    CONSTRAINT uq_class_member UNIQUE (batch, uid)
  )`,
  // Work that only one instance may do at a time.
  'CREATE TABLE IF NOT EXISTS leases (name VARCHAR(50) PRIMARY KEY, held_until TIMESTAMP NOT NULL)',

  // Internships, hackathons and contests, as last read from other sites.
  'CREATE TABLE IF NOT EXISTS feeds (name VARCHAR(50) PRIMARY KEY, content JSONB, next_check_at TIMESTAMP NOT NULL)',

  // Shared across instances, unlike a counter in memory.
  'CREATE TABLE IF NOT EXISTS assistant_calls (called_at TIMESTAMP NOT NULL)',
  'CREATE TABLE IF NOT EXISTS login_attempts (address VARCHAR(100) NOT NULL, attempted_at TIMESTAMP NOT NULL)',

  `INSERT INTO tracking_scopes (scope_type, scope_value, display_name, is_active, created_at)
    SELECT 'global', '*', 'Global Public GitHub', TRUE, timezone('UTC', now())
    WHERE NOT EXISTS (SELECT 1 FROM tracking_scopes WHERE scope_type = 'global')
    ON CONFLICT DO NOTHING`,

  'CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)',
  `INSERT INTO schema_version (version) VALUES (${VERSION}) ON CONFLICT DO NOTHING`,
];

/** Creates missing tables and indexes on the first request after a deploy that needs them. */
export async function migrate(db: { query: Db['query']; transaction<T>(run: (tx: Db) => Promise<T>): Promise<T> }) {
  try {
    const [row] = await db.query('SELECT max(version) AS version FROM schema_version');
    if (row.version >= VERSION) return;
  } catch (error) {
    if ((error as { code?: string }).code !== '42P01') throw error; // anything but a missing table
  }
  await db.transaction(async tx => {
    // Several instances can start at once.
    await tx.query('SELECT pg_advisory_xact_lock(4751289)');
    for (const statement of statements) await tx.query(statement);
  });
}
