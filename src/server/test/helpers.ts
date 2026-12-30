import { NextRequest } from 'next/server';
import { vi } from 'vitest';
import { db, now, type Row } from '../db';

export const background: (() => Promise<void>)[] = [];

/** Runs everything a route scheduled for after its response. */
export async function runBackground() {
  while (background.length) await background.shift()!();
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export const reset = () =>
  db.query('TRUNCATE students, pull_requests, sync_logs, sync_jobs, repository_stats, assistant_calls, roster_imports, class_members, leases, feeds RESTART IDENTITY CASCADE');

export async function insert(table: string, row: Row) {
  const names = Object.keys(row);
  const [created] = await db.query(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    Object.values(row));
  return created;
}

export const addStudent = (username: string, changes: Row = {}) => insert('students', {
  github_username: username, display_name: null, profile_url: `https://github.com/${username}`, is_active: true,
  created_at: now(), updated_at: now(), last_synced_at: now(-HOUR), ...changes,
});

let sequence = 0;

export function addPullRequest(studentId: number, changes: Row = {}) {
  const number = changes.pr_number ?? ++sequence;
  const owner = changes.repository_owner ?? 'acme';
  const name = changes.repository_name ?? 'app';
  return insert('pull_requests', {
    github_id: number, github_node_id: `PR_${number}`, student_id: studentId, repository_full_name: `${owner}/${name}`,
    repository_owner: owner, repository_name: name, organization_name: owner, pr_number: number, title: 'Fix',
    html_url: `https://github.com/${owner}/${name}/pull/${number}`, state: 'closed', status: 'MERGED', is_draft: false,
    author_username: 'someone', created_at_github: now(-HOUR), base_branch: 'main', commits: 0, additions: 0,
    deletions: 0, changed_files: 0, comments: 0, review_comments: 0, last_checked_at: now(), ...changes,
  });
}

export const searchItem = (number: number, changes: Row = {}) => ({
  id: number, node_id: `PR_${number}`, number, title: `Change ${number}`, state: 'open', draft: false, comments: 1,
  html_url: `https://github.com/acme/app/pull/${number}`, repository_url: 'https://github.test/repos/acme/app',
  created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-02T10:00:00Z', closed_at: null,
  user: { login: 'someone', id: 7 }, pull_request: { merged_at: null }, ...changes,
});

export const detail = (number: number, changes: Row = {}) => ({
  ...searchItem(number), merged_at: null, merged_by: null, commits: 4, additions: 30, deletions: 20, changed_files: 3,
  review_comments: 2, base: { ref: 'main', repo: { full_name: 'acme/app', owner: { login: 'acme', type: 'Organization' } } },
  head: { ref: 'fix' }, ...changes,
});

export const counts = (additions: number) => ({
  additions, deletions: 1, changedFiles: 1, baseRefName: 'main', headRefName: 'fix', commits: { totalCount: 1 },
  mergedBy: { login: 'maintainer' },
});

type Reply = Response | object;
interface GitHub {
  search?: (query: string, page: number) => Reply;
  pull?: (path: string) => Reply;
  counts?: (ids: string[]) => Reply;
  other?: (url: URL) => Reply;
}

export const failure = (status: number, headers = {}) => Response.json({ message: `failure ${status}` }, { status, headers });
export const rateLimited = (seconds: number) => failure(403, {
  'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + seconds),
});

/** Replaces GitHub. Returns the list of requests made. */
export function mockGitHub(github: GitHub = {}) {
  const requests: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    let reply: Reply;
    if (url.pathname === '/search/issues') {
      const query = url.searchParams.get('q')!;
      requests.push(query);
      const result = github.search?.(query, Number(url.searchParams.get('page'))) ?? [];
      reply = Array.isArray(result) ? { total_count: result.length, items: result } : result;
    } else if (url.pathname === '/graphql') {
      const { ids } = JSON.parse(init!.body as string).variables;
      requests.push(`counts ${ids.join(' ')}`);
      const result = github.counts?.(ids) ?? ids.map(() => null);
      reply = Array.isArray(result) ? { data: { nodes: result } } : result;
    } else {
      requests.push(url.pathname);
      reply = (url.pathname.includes('/pulls/') ? github.pull?.(url.pathname) : github.other?.(url)) ?? failure(404);
    }
    return reply instanceof Response ? reply : Response.json(reply);
  }));
  return requests;
}

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Calls a route handler the way Next.js does, from a browser on the teacher's computer. */
export async function call(handler: Handler, path: string, { params = {}, body, ...init }: {
  params?: Record<string, string | number>; body?: unknown; method?: string; headers?: Record<string, string>;
} = {}) {
  const request = new NextRequest(`http://localhost:3000/api${path}`, {
    ...init, headers: { host: 'localhost:3000', ...init.headers }, ...(body !== undefined && { method: init.method ?? 'POST', body: JSON.stringify(body) }),
  });
  const response = await handler(request, {
    params: Promise.resolve(Object.fromEntries(Object.entries(params).map(([name, value]) => [name, String(value)]))),
  });
  const text = await response.text();
  return { status: response.status, text, json: (text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : null) as any };
}
