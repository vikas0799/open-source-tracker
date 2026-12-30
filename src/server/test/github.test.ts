import { beforeEach, expect, it, vi } from 'vitest';
import {
  buildQuery, clip, GitHubAuthError, GitHubClient, GitHubError, GitHubNotFoundError, GitHubRateLimitError, OutOfTimeError,
} from '../github';
import { failure, mockGitHub, rateLimited } from './helpers';

beforeEach(() => { vi.useFakeTimers(); });

/** Lets every pause elapse and returns the outcome. */
async function settle<T>(work: Promise<T>) {
  const result = work.then(value => ({ value }), error => ({ error }));
  await vi.runAllTimersAsync();
  return result as Promise<{ value?: T; error?: Error }>;
}

it('retries server errors, then reports them', async () => {
  const replies = [failure(502), failure(503), { login: 'octocat' }];
  mockGitHub({ other: () => replies.shift()! });
  expect((await settle(new GitHubClient().getUser('octocat'))).value).toEqual({ login: 'octocat' });

  const requests = mockGitHub({ other: () => failure(502) });
  const { error } = await settle(new GitHubClient().getUser('octocat'));
  expect(error).toBeInstanceOf(GitHubError);
  expect(requests).toHaveLength(3);
});

it('does not retry a missing user or a rejected token', async () => {
  let requests = mockGitHub({ other: () => failure(404) });
  expect((await settle(new GitHubClient().getUser('nobody'))).error).toBeInstanceOf(GitHubNotFoundError);
  expect(requests).toHaveLength(1);
  requests = mockGitHub({ other: () => failure(401) });
  expect((await settle(new GitHubClient().getUser('octocat'))).error).toBeInstanceOf(GitHubAuthError);
  expect(requests).toHaveLength(1);
});

it('never repeats a malformed token in an error', async () => {
  vi.stubEnv('GITHUB_TOKEN', 'secret value\nwith a line break');
  const requests = mockGitHub();
  const { error } = await settle(new GitHubClient().getUser('octocat'));
  expect(error).toBeInstanceOf(GitHubAuthError);
  expect(error!.message).not.toContain('secret');
  expect(requests).toEqual([]);
});

it('accepts a token pasted with its prefix', async () => {
  vi.stubEnv('GITHUB_TOKEN', 'Bearer abc');
  mockGitHub({ other: () => ({}) });
  await settle(new GitHubClient().getUser('octocat'));
  expect(vi.mocked(fetch).mock.calls[0][1]!.headers).toMatchObject({ Authorization: 'Bearer abc' });
});

it('waits out a short rate limit only in background work', async () => {
  const replies = () => [rateLimited(20), { total_count: 0, items: [] }];
  let queue = replies();
  mockGitHub({ search: () => queue.shift()! });
  expect((await settle(new GitHubClient(Date.now() + 270_000).searchPullRequests('q', 1))).value).toBeDefined();

  queue = replies();
  const { error } = await settle(new GitHubClient().searchPullRequests('q', 1));
  expect(error).toBeInstanceOf(GitHubRateLimitError);
  expect((error as GitHubRateLimitError).resetAt).toBeGreaterThan(0);
});

it('reports a long rate limit immediately, with the time it resets', async () => {
  mockGitHub({ search: () => rateLimited(1800) });
  const started = Date.now();
  const { error } = await settle(new GitHubClient(started + 270_000).searchPullRequests('q', 1));
  expect((error as GitHubRateLimitError).resetAt! - started).toBeGreaterThan(1_790_000);
  expect(Date.now() - started).toBeLessThan(5_000);
});

it('paces background searches and stops before the deadline', async () => {
  const requests = mockGitHub();
  const started = Date.now();
  const client = new GitHubClient(started + 10_000);
  const { error } = await settle((async () => { for (;;) await client.searchPullRequests('q', 1); })());
  expect(error).toBeInstanceOf(OutOfTimeError);
  expect(requests).toHaveLength(5);
  expect(Date.now() - started).toBeLessThanOrEqual(10_000);
});

it('reads stars only from the public repository it asked for', async () => {
  const stars = async (name: string, reply: object) => {
    mockGitHub({ other: () => reply });
    return (await settle(new GitHubClient().getStars(name))).value;
  };
  expect(await stars('acme/app', { private: false, full_name: 'Acme/App', stargazers_count: 12 })).toBe(12);
  expect(await stars('acme/app', { private: true, full_name: 'acme/app', stargazers_count: 12 })).toBeNull();
  expect(await stars('acme/app', { private: false, full_name: 'other/app', stargazers_count: 12 })).toBeNull();
  expect(await stars('acme/..', {})).toBeNull();
});

it('builds search queries for every scope', () => {
  const query = (scope_type: string, scope_value: string, from?: string, to?: string) =>
    buildQuery('alice', { scope_type, scope_value }, 'created', from, to);
  expect(query('global', '*')).toBe('is:pr author:alice');
  expect(query('organization', 'acme', '2026-01-01')).toBe('is:pr author:alice org:acme created:>=2026-01-01');
  expect(query('repository', 'acme/app', '2026-01-01', '2026-02-01'))
    .toBe('is:pr author:alice repo:acme/app created:2026-01-01..2026-02-01');
});

it('never splits an emoji when shortening text', () => {
  expect(clip('a🎉b', 2)).toBe('a🎉');
  expect(clip('short', 500)).toBe('short');
});
