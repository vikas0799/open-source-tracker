import { db, now, type Db } from './db';
import {
  buildQuery, clip, GitHubAuthError, GitHubError, GitHubRateLimitError, OutOfTimeError,
  type GitHubClient, type PullRequestDetail, type Scope, type SearchItem,
} from './github';

const DAY = 86_400_000;
/** Deleted, private or blocked. Retrying cannot help. */
const UNAVAILABLE = [403, 404, 410, 451];

type Payload = SearchItem | PullRequestDetail;

interface Target {
  owner: string;
  repository: string;
  number: number;
  /** Absent for a stored open pull request that the search did not return. */
  item?: SearchItem;
}

const isDetail = (payload: Payload): payload is PullRequestDetail => 'base' in payload;

/** A pull request is merged only when GitHub gives a merge time. A closed one is never assumed to be. */
export function classify(state: string, mergedAt: string | null | undefined) {
  if (mergedAt) return 'MERGED';
  return state?.toLowerCase() === 'open' ? 'OPEN' : 'CLOSED_UNMERGED';
}

function locate(item: SearchItem): Target {
  const parts = item.repository_url?.replace(/\/+$/, '').split('/').slice(-2) ?? item.html_url.split('/').slice(3, 5);
  return { owner: parts[0] ?? 'unknown', repository: parts[1] ?? 'unknown', number: item.number, item };
}

export function toRow(payload: Payload, studentId: number, username: string) {
  const detail = isDetail(payload) ? payload : undefined;
  const fullName = detail?.base.repo?.full_name ?? (() => {
    const [owner, repository] = payload.html_url.split('/').slice(3, 5);
    return `${owner ?? 'unknown'}/${repository ?? 'unknown'}`;
  })();
  const [owner, name] = fullName.split('/');
  const external = detail?.base.repo?.owner.type === 'Organization' || owner.toLowerCase() !== username.toLowerCase();
  const mergedAt = payload.merged_at ?? payload.pull_request?.merged_at ?? null;
  return {
    github_id: payload.id,
    github_node_id: payload.node_id,
    student_id: studentId,
    repository_full_name: fullName,
    repository_owner: owner,
    repository_name: name,
    organization_name: external ? owner : null,
    pr_number: payload.number,
    title: clip((payload.title ?? '').trim(), 500),
    html_url: clip(payload.html_url, 500),
    state: payload.state.toLowerCase(),
    status: classify(payload.state, mergedAt),
    is_draft: Boolean(payload.draft),
    author_username: payload.user?.login ?? username,
    author_github_id: payload.user?.id ?? null,
    created_at_github: payload.created_at,
    updated_at_github: payload.updated_at ?? null,
    closed_at: payload.closed_at ?? null,
    merged_at: mergedAt,
    comments: payload.comments ?? 0,
    // Search results omit the columns below. `detailed` says whether to overwrite stored values with them.
    detailed: detail !== undefined,
    merged_by: detail?.merged_by?.login ?? null,
    base_branch: detail ? clip(detail.base.ref, 150) : null,
    head_branch: detail?.head ? clip(detail.head.ref, 150) : null,
    commits: detail?.commits ?? 0,
    additions: detail?.additions ?? 0,
    deletions: detail?.deletions ?? 0,
    changed_files: detail?.changed_files ?? 0,
    review_comments: detail?.review_comments ?? 0,
  };
}

/** Searches one scope. GitHub returns at most 1,000 results, so larger searches are split by date. */
export async function searchScope(
  client: GitHubClient, username: string, scope: Scope, field: 'created' | 'updated', from?: string, to?: string,
): Promise<{ items: SearchItem[]; complete: boolean }> {
  const query = buildQuery(username, scope, field, from, to);
  const items: SearchItem[] = [];
  let complete = true;
  for (let page = 1; page <= 10; page++) {
    const result = await client.searchPullRequests(query, page);
    if (page === 1 && result.total_count > 1000) {
      const start = Date.parse(from ?? '2008-01-01');
      const end = Date.parse(to ?? now().slice(0, 10));
      if (start < end) {
        const middle = start + Math.floor((end - start) / DAY / 2) * DAY;
        for (const [lower, upper] of [[start, middle], [middle + DAY, end]]) {
          const part = await searchScope(client, username, scope, field,
            new Date(lower).toISOString().slice(0, 10), new Date(upper).toISOString().slice(0, 10));
          items.push(...part.items);
          complete &&= part.complete;
        }
        return { items, complete };
      }
      complete = false; // a single day exceeds the ceiling
    }
    if (result.incomplete_results) complete = false;
    items.push(...result.items.filter(item => item.pull_request));
    if (result.items.length < 100 || page * 100 >= result.total_count) break;
  }
  return { items, complete };
}

export interface SyncResult {
  status: 'SUCCESS' | 'PARTIAL';
  discovered: number;
  created: number;
  updated: number;
}

/**
 * Updates one student. The first sync reads their whole history. Later ones read recent activity and refresh
 * pull requests that were still open. Safe to repeat or interrupt at any point.
 */
export async function syncStudent(studentId: number, client: GitHubClient, full = false): Promise<SyncResult> {
  const [student] = await db.query('SELECT github_username, display_name, last_synced_at FROM students WHERE id = $1', [studentId]);
  if (!student) throw new Error(`Student ${studentId} no longer exists.`);
  const username: string = student.github_username;
  const since: string | undefined = full || !student.last_synced_at ? undefined
    // Two days of overlap cover updates that GitHub indexed late.
    : new Date(Date.parse(student.last_synced_at) - 2 * DAY).toISOString().slice(0, 10);

  const scopes = await db.query<Scope>('SELECT scope_type, scope_value FROM tracking_scopes WHERE is_active ORDER BY id');
  const [log] = await db.query(
    `INSERT INTO sync_logs (student_id, started_at, status, discovered_count, new_pr_count, updated_pr_count, is_complete)
     VALUES ($1, $2, 'IN_PROGRESS', 0, 0, 0, TRUE) RETURNING id`, [studentId, now()]);

  try {
    let complete = true;
    const targets = new Map<string, Target>();
    const key = (target: Target) => `${target.owner}/${target.repository}#${target.number}`.toLowerCase();
    for (const scope of scopes.length ? scopes : [{ scope_type: 'global', scope_value: '*' }]) {
      const found = await searchScope(client, username, scope, since ? 'updated' : 'created', since);
      complete &&= found.complete;
      for (const item of found.items) {
        const target = locate(item);
        targets.set(key(target), target);
      }
    }
    if (since) {
      const open = await db.query<Target>(
        `SELECT repository_owner AS owner, repository_name AS repository, pr_number AS number
         FROM pull_requests WHERE student_id = $1 AND status = 'OPEN' ORDER BY id`, [studentId]);
      for (const target of open) if (!targets.has(key(target))) targets.set(key(target), target);
    }

    // Keyed by node ID: a renamed repository can appear under its old and its new name.
    const payloads = new Map<string, Payload>();
    for (const { owner, repository, number, item } of targets.values()) {
      if (item) {
        if (!payloads.has(item.node_id)) payloads.set(item.node_id, item);
        continue;
      }
      try {
        const detail = await client.getPullRequest(owner, repository, number);
        payloads.set(detail.node_id, detail);
      } catch (error) {
        if (error instanceof GitHubAuthError || error instanceof GitHubRateLimitError
          || error instanceof OutOfTimeError) throw error;
        // A pull request that is gone for good keeps its last known state. Marking the sync
        // incomplete would repeat it on every run.
        if (!(error instanceof GitHubError && UNAVAILABLE.includes(error.status ?? 0))) complete = false;
        console.warn(`Pull request ${owner}/${repository}#${number} unavailable:`, (error as Error).message);
      }
    }

    const rows = [...payloads.values()].map(payload => toRow(payload, studentId, username));
    const status = complete ? 'SUCCESS' : 'PARTIAL';
    const saved = await db.transaction(async tx => {
      const result = await savePullRequests(tx, rows);
      const finished = now();
      if (complete) {
        await tx.query('UPDATE students SET last_synced_at = $2, updated_at = $2 WHERE id = $1', [studentId, finished]);
      }
      await tx.query(
        `UPDATE sync_logs SET finished_at = $2, status = $3, is_complete = $4, discovered_count = $5,
           new_pr_count = $6, updated_pr_count = $7 WHERE id = $1`,
        [log.id, finished, status, complete, targets.size, result.created, result.updated]);
      return result;
    });
    // Saved first, so running out of time here only delays the counts.
    await fillCounts(studentId, client, rows.filter(row => !row.detailed).map(row => row.github_node_id));
    if (!student.display_name) await fillName(studentId, client, username);
    return { status, discovered: targets.size, ...saved };
  } catch (error) {
    await db.query(
      `UPDATE sync_logs SET finished_at = $2, status = 'FAILED', is_complete = FALSE, error_message = $3
       WHERE id = $1 AND status = 'IN_PROGRESS'`, [log.id, now(), (error as Error).message]);
    throw error;
  }
}

/** Students added by username alone get the name on their GitHub profile. Without it the sync is still complete. */
async function fillName(studentId: number, client: GitHubClient, username: string) {
  try {
    const { name } = await client.getUser(username);
    await db.query(`UPDATE students SET display_name = $2 WHERE id = $1 AND coalesce(display_name, '') = ''`,
      [studentId, clip(name?.trim() || username, 150)]);
  } catch (error) {
    console.warn(`Could not read the GitHub profile of ${username}:`, (error as Error).message);
  }
}

const COLUMNS = {
  github_id: 'bigint', github_node_id: 'text', student_id: 'int', repository_full_name: 'text',
  repository_owner: 'text', repository_name: 'text', organization_name: 'text', pr_number: 'int', title: 'text',
  html_url: 'text', state: 'text', status: 'text', is_draft: 'boolean', author_username: 'text',
  author_github_id: 'bigint', created_at_github: 'timestamp', updated_at_github: 'timestamp',
  closed_at: 'timestamp', merged_at: 'timestamp', comments: 'int',
};
const DETAIL_COLUMNS = {
  merged_by: 'text', base_branch: 'text', head_branch: 'text', commits: 'int', additions: 'int',
  deletions: 'int', changed_files: 'int', review_comments: 'int',
};
const ALL_COLUMNS = { ...COLUMNS, ...DETAIL_COLUMNS };
const names = Object.keys(ALL_COLUMNS).join(', ');
const recordset = (columns: Record<string, string>) =>
  `jsonb_to_recordset($1::jsonb) AS r(${Object.entries(columns).map(([name, type]) => `${name} ${type}`).join(', ')})`;

/** Matches stored pull requests by node ID, then by repository and number, and writes in batches. */
export async function savePullRequests(tx: Db, rows: ReturnType<typeof toRow>[]) {
  let created = 0;
  let updated = 0;
  for (let offset = 0; offset < rows.length; offset += 250) {
    const batch = rows.slice(offset, offset + 250);
    const stored = await tx.query(
      `SELECT id, github_node_id, repository_full_name, pr_number FROM pull_requests
       WHERE github_node_id = ANY($1::text[])
          OR (repository_full_name, pr_number) IN (SELECT * FROM unnest($2::text[], $3::int[]))`,
      [batch.map(row => row.github_node_id), batch.map(row => row.repository_full_name), batch.map(row => row.pr_number)]);
    const byNode = new Map(stored.map(pr => [pr.github_node_id, pr.id]));
    const byNumber = new Map(stored.map(pr => [`${pr.repository_full_name}#${pr.pr_number}`, pr.id]));
    const updates = new Map<number, object>();
    const inserts: object[] = [];
    for (const row of batch) {
      const id = byNode.get(row.github_node_id) ?? byNumber.get(`${row.repository_full_name}#${row.pr_number}`);
      if (id === undefined) inserts.push(row);
      else updates.set(id, { id, ...row });
    }
    if (updates.size) {
      const set = [
        ...Object.keys(COLUMNS).map(name => `${name} = r.${name}`),
        ...Object.keys(DETAIL_COLUMNS).map(name => `${name} = CASE WHEN r.detailed THEN r.${name} ELSE p.${name} END`),
      ].join(', ');
      await tx.query(
        `UPDATE pull_requests p SET ${set}, last_checked_at = $2
         FROM ${recordset({ id: 'int', detailed: 'boolean', ...ALL_COLUMNS })} WHERE p.id = r.id`,
        [JSON.stringify([...updates.values()]), now()]);
    }
    if (inserts.length) {
      await tx.query(
        `INSERT INTO pull_requests (${names}, last_checked_at) SELECT ${names}, $2::timestamp FROM ${recordset(ALL_COLUMNS)}`,
        [JSON.stringify(inserts), now()]);
    }
    created += inserts.length;
    updated += updates.size;
  }
  return { created, updated };
}

/** Best effort. A sync succeeds without counts, and the next one fills the gaps. */
async function fillCounts(studentId: number, client: GitHubClient, changed: string[]) {
  if (!client.authenticated) return;
  // Every pull request has a base branch, so a missing one means its counts were never fetched.
  const missing = await db.query(
    'SELECT github_node_id FROM pull_requests WHERE student_id = $1 AND base_branch IS NULL ORDER BY id', [studentId]);
  const nodeIds = [...new Set([...changed, ...missing.map(row => row.github_node_id as string)])];
  let failures = 0;
  for (let offset = 0; offset < nodeIds.length && failures < 3; offset += 50) {
    try {
      const counts = await client.getCounts(nodeIds.slice(offset, offset + 50));
      if (!counts.length) continue;
      await db.query(
        `UPDATE pull_requests p SET commits = r.commits, additions = r.additions, deletions = r.deletions,
           changed_files = r.changed_files, merged_by = r.merged_by, base_branch = r.base_branch,
           head_branch = r.head_branch
         FROM ${recordset({
           github_node_id: 'text', commits: 'int', additions: 'int', deletions: 'int', changed_files: 'int',
           merged_by: 'text', base_branch: 'text', head_branch: 'text',
         })} WHERE p.github_node_id = r.github_node_id`, [JSON.stringify(counts)]);
    } catch (error) {
      console.warn('Pull request counts deferred:', (error as Error).message);
      if (error instanceof GitHubRateLimitError || error instanceof OutOfTimeError) return;
      failures++;
    }
  }
}
