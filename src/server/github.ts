import { config } from './config';

const MAX_ATTEMPTS = 3;
const TIMEOUT_MS = 30_000;
/** GitHub allows 30 searches a minute with a token. Background work stays below that. */
const SEARCH_INTERVAL_MS = 2_400;
/** Search limits reset within a minute. Waiting is cheaper than starting the student again. */
const MAX_WAIT_MS = 70_000;

export const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export class GitHubError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export class GitHubAuthError extends GitHubError {
  static readonly code = 'github_auth_failed';
  static readonly detail = 'GitHub rejected the sync token. Ask the administrator to update it and retry.';
  constructor() {
    super(GitHubAuthError.detail, 401);
  }
}

export class GitHubNotFoundError extends GitHubError {}

export class GitHubRateLimitError extends GitHubError {
  /** @param resetAt when requests are allowed again, in epoch milliseconds */
  constructor(readonly resetAt?: number) {
    super('GitHub rate limit exceeded.', 403);
  }
}

/** The function is about to reach its time limit. */
export class OutOfTimeError extends Error {
  constructor() {
    super('This sync ran out of time and will be repeated in the next run.');
  }
}

export interface SearchItem {
  id: number;
  node_id: string;
  number: number;
  title: string | null;
  html_url: string;
  state: string;
  draft?: boolean;
  created_at: string;
  updated_at: string | null;
  closed_at: string | null;
  merged_at?: string | null;
  comments?: number;
  repository_url?: string;
  pull_request?: { merged_at?: string | null } | null;
  user?: { login: string; id: number } | null;
}

export interface PullRequestDetail extends SearchItem {
  base: { ref: string; repo: { full_name: string; owner: { login: string; type: string } } | null };
  head: { ref: string } | null;
  merged_by: { login: string } | null;
  commits: number;
  additions: number;
  deletions: number;
  changed_files: number;
  review_comments: number;
}

interface SearchResult {
  total_count: number;
  incomplete_results?: boolean;
  items: SearchItem[];
}

export interface Counts {
  github_node_id: string;
  commits: number;
  additions: number;
  deletions: number;
  changed_files: number;
  merged_by: string | null;
  base_branch: string;
  head_branch: string;
}

/** Cuts by character, so an emoji at the limit is never split in half. */
export const clip = (text: string, length: number) =>
  text.length <= length ? text : [...text].slice(0, length).join('');

const COUNTS_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on PullRequest {
      additions deletions changedFiles baseRefName headRefName
      commits { totalCount }
      mergedBy { login }
    }
  }
}`;

interface RequestOptions {
  params?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

export class GitHubClient {
  private readonly token: string;
  private lastSearch = 0;

  /** @param deadline for background work: paces searches, waits out short rate limits and stops in time */
  constructor(private readonly deadline?: number) {
    this.token = config.githubToken.replace(/^(bearer|token)\s+/i, '');
  }

  get authenticated() {
    return this.token !== '';
  }

  get outOfTime() {
    return this.deadline !== undefined && Date.now() >= this.deadline;
  }

  private headers() {
    // Checked here because fetch would repeat a malformed header value in its error message.
    if (this.token && !/^[\x21-\x7e]+$/.test(this.token)) throw new GitHubAuthError();
    return {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'CampusMerge-Student-Tracker/2.0',
      ...(this.token && { Authorization: `Bearer ${this.token}` }),
    };
  }

  /** Pauses only if there is still time to do something useful afterwards. */
  private async pause(ms: number) {
    if (this.deadline !== undefined && Date.now() + ms >= this.deadline) return false;
    await sleep(ms);
    return true;
  }

  private async request<T>(path: string, { params, body, timeoutMs = TIMEOUT_MS }: RequestOptions = {}): Promise<T> {
    const url = `${config.githubApiUrl}${path}${params ? `?${new URLSearchParams(params)}` : ''}`;
    const headers = this.headers();
    let waited = false;

    for (let attempt = 1; ; attempt++) {
      if (this.outOfTime) throw new OutOfTimeError();
      const remaining = this.deadline === undefined ? Infinity : this.deadline - Date.now();
      const retry = () => (attempt < MAX_ATTEMPTS ? this.pause(1500 * 2 ** (attempt - 1)) : Promise.resolve(false));

      let response: Response;
      let text: string;
      try {
        // Redirects are followed: GitHub moves renamed and transferred repositories to a new address.
        response = await fetch(url, {
          method: body === undefined ? 'GET' : 'POST',
          headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, remaining))),
          cache: 'no-store',
        });
        text = await response.text();
      } catch (error) {
        if (this.outOfTime) throw new OutOfTimeError();
        if (await retry()) continue;
        const cause = (error as { cause?: { code?: string } }).cause?.code ?? (error as Error).name;
        throw new GitHubError(`Could not reach GitHub (${cause}).`);
      }

      if (response.ok) {
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new GitHubError('GitHub returned an unreadable response.', response.status);
        }
      }
      const { status } = response;
      if (status === 401) throw new GitHubAuthError();
      if (status === 404) throw new GitHubNotFoundError(`Not found on GitHub: ${path}`, 404);

      if (status === 403 || status === 429) {
        const exhausted = response.headers.get('x-ratelimit-remaining') === '0';
        if (exhausted || /rate limit/i.test(text)) {
          const retryAfter = Number(response.headers.get('retry-after'));
          const reset = Number(response.headers.get('x-ratelimit-reset'));
          const resetAt = retryAfter ? Date.now() + retryAfter * 1000 : exhausted && reset ? reset * 1000 : undefined;
          const wait = resetAt === undefined ? Infinity : Math.max(0, resetAt - Date.now()) + 1000;
          if (this.deadline !== undefined && !waited && wait <= MAX_WAIT_MS && await this.pause(wait)) {
            waited = true;
            attempt--;
            continue;
          }
          throw new GitHubRateLimitError(resetAt);
        }
      }
      if ((status === 403 || status === 429 || status >= 500) && await retry()) continue;
      throw new GitHubError(`GitHub API error ${status}: ${text.slice(0, 500)}`, status);
    }
  }

  getUser(username: string) {
    return this.request<{ login: string; id: number; name: string | null; html_url: string }>(
      `/users/${encodeURIComponent(username)}`);
  }

  async searchPullRequests(query: string, page: number) {
    if (this.deadline !== undefined) {
      const wait = this.lastSearch + SEARCH_INTERVAL_MS - Date.now();
      if (wait > 0 && !await this.pause(wait)) throw new OutOfTimeError();
      this.lastSearch = Date.now();
    }
    return this.request<SearchResult>('/search/issues', {
      params: { q: query, page: String(page), per_page: '100', sort: 'created', order: 'desc' },
    });
  }

  getPullRequest(owner: string, repository: string, number: number) {
    return this.request<PullRequestDetail>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/pulls/${number}`);
  }

  /** Fetches the columns that search results omit, for up to 100 pull requests. Needs a token. */
  async getCounts(nodeIds: string[]): Promise<Counts[]> {
    const result = await this.request<{ data?: { nodes?: ({
      additions: number; deletions: number; changedFiles: number; baseRefName: string; headRefName: string;
      commits: { totalCount: number }; mergedBy: { login: string } | null;
    } | null)[] } }>('/graphql', { body: { query: COUNTS_QUERY, variables: { ids: nodeIds } } });
    const nodes = result.data?.nodes;
    if (!nodes) throw new GitHubError('GitHub returned no pull request counts.');
    // Results keep the requested order, with null for pull requests this token cannot see.
    return nodes.flatMap((pr, index) => (pr?.commits ? [{
      github_node_id: nodeIds[index],
      commits: pr.commits.totalCount,
      additions: pr.additions,
      deletions: pr.deletions,
      changed_files: pr.changedFiles,
      merged_by: pr.mergedBy?.login ?? null,
      base_branch: clip(pr.baseRefName, 150),
      head_branch: clip(pr.headRefName, 150),
    }] : []));
  }

  /** Stars of a public repository, or null if the name now belongs to something else. */
  async getStars(fullName: string): Promise<number | null> {
    if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(fullName) || /\/\.{1,2}$/.test(fullName)) return null;
    const repository = await this.request<{ stargazers_count?: number; private?: boolean; full_name?: string }>(
      `/repos/${fullName}`, { timeoutMs: 5_000 });
    const { stargazers_count: stars } = repository;
    const same = repository.private === false && repository.full_name?.toLowerCase() === fullName.toLowerCase();
    return same && Number.isInteger(stars) && stars! >= 0 ? stars! : null;
  }
}

export interface Scope {
  scope_type: string;
  scope_value: string;
}

export function buildQuery(author: string, scope: Scope, field: 'created' | 'updated', from?: string, to?: string) {
  const parts = ['is:pr', `author:${author}`];
  if (scope.scope_value && scope.scope_value !== '*') {
    if (scope.scope_type === 'organization') parts.push(`org:${scope.scope_value}`);
    if (scope.scope_type === 'repository') parts.push(`repo:${scope.scope_value}`);
  }
  if (from && to) parts.push(`${field}:${from}..${to}`);
  else if (from) parts.push(`${field}:>=${from}`);
  else if (to) parts.push(`${field}:<=${to}`);
  return parts.join(' ');
}
