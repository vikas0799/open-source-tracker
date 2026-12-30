import { db, now } from './db';
import { GitHubAuthError, GitHubError, GitHubRateLimitError, OutOfTimeError, type GitHubClient } from './github';

const DAY = 86_400_000;
const BATCH = 200;

/** Refreshes star counts for repositories with merged work, using time left over after syncing. */
export async function refreshStars(client: GitHubClient, deadline: number) {
  const targets = await db.query<{ repo: string }>(
    `SELECT lower(p.repository_full_name) AS repo FROM pull_requests p
     JOIN students s ON s.id = p.student_id
     LEFT JOIN repository_stats r ON r.full_name = lower(p.repository_full_name)
     WHERE s.is_active AND p.status = 'MERGED'
       AND lower(p.repository_owner) NOT IN ('', 'unknown', lower(s.github_username))
       AND (r.checked_at IS NULL OR r.checked_at < $1)
     GROUP BY repo, r.checked_at ORDER BY r.checked_at NULLS FIRST, count(*) DESC, repo LIMIT ${BATCH}`,
    [now(-7 * DAY)]);

  const updates: { full_name: string; stars: number | null; checked_at: string }[] = [];
  for (const { repo } of targets) {
    if (Date.now() + 6_000 >= deadline) break;
    let stars: number | null = null;
    try {
      stars = await client.getStars(repo);
    } catch (error) {
      if (error instanceof GitHubAuthError || error instanceof GitHubRateLimitError || error instanceof OutOfTimeError) break;
      // Keep the last known value on a temporary error. A missing repository has no stars to show.
      if (!(error instanceof GitHubError && [404, 410, 451].includes(error.status ?? 0))) break;
    }
    updates.push({ full_name: repo, stars, checked_at: now() });
  }
  if (updates.length) {
    await db.query(
      `INSERT INTO repository_stats (full_name, stars, checked_at)
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(full_name text, stars int, checked_at timestamp)
       ON CONFLICT (full_name) DO UPDATE SET stars = excluded.stars, checked_at = excluded.checked_at`,
      [JSON.stringify(updates)]);
  }
  return updates.length;
}
