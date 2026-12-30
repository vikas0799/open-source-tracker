import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, now, type Row } from '../db';
import { GitHubClient } from '../github';
import { classify, searchScope, syncStudent } from '../sync';
import { addPullRequest, addStudent, counts, DAY, detail, failure, insert, mockGitHub, rateLimited, reset, searchItem } from './helpers';

beforeEach(reset);

const sync = (student: Row, full = false) => syncStudent(student.id, new GitHubClient(), full);
const stored = (where = 'TRUE') => db.query(`SELECT * FROM pull_requests WHERE ${where} ORDER BY pr_number`);
const reload = async (student: Row) => (await db.query('SELECT * FROM students WHERE id = $1', [student.id]))[0];

it.each([
  ['closed', '2026-12-01T00:00:00Z', 'MERGED'], ['open', null, 'OPEN'], ['closed', null, 'CLOSED_UNMERGED'],
])('classifies %s with merge time %s as %s', (state, mergedAt, status) => {
  expect(classify(state, mergedAt)).toBe(status);
});

describe('first sync', () => {
  it('stores the whole history with its code counts', async () => {
    const student = await addStudent('alice', { display_name: 'Alice', last_synced_at: null });
    const requests = mockGitHub({
      search: () => [
        searchItem(1, { state: 'closed', closed_at: '2026-12-03T00:00:00Z', pull_request: { merged_at: '2026-12-03T00:00:00Z' } }),
        searchItem(2, { title: `${'x'.repeat(499)}🎉 and more` }),
        { ...searchItem(3), pull_request: undefined }, // an issue
      ],
      counts: ids => ids.map((_, index) => counts(100 + index)),
    });
    expect(await sync(student)).toEqual({ status: 'SUCCESS', discovered: 2, created: 2, updated: 0 });
    expect(requests).toEqual(['is:pr author:alice', 'counts PR_1 PR_2']);
    const [merged, open] = await stored();
    expect(merged).toMatchObject({
      status: 'MERGED', merged_at: '2026-12-03T00:00:00Z', additions: 100, base_branch: 'main', merged_by: 'maintainer',
      organization_name: 'acme', student_id: student.id,
    });
    expect(open).toMatchObject({ status: 'OPEN', additions: 101, title: `${'x'.repeat(499)}🎉` });
    expect((await reload(student)).last_synced_at).not.toBeNull();
    const [log] = await db.query('SELECT * FROM sync_logs');
    expect(log).toMatchObject({ status: 'SUCCESS', new_pr_count: 2, is_complete: true });
  });

  it('counts work in the student’s own repositories as personal', async () => {
    const student = await addStudent('Alice', { last_synced_at: null });
    const own = searchItem(1, { html_url: 'https://github.com/alice/site/pull/1', repository_url: 'https://github.test/repos/alice/site' });
    mockGitHub({ search: () => [own] });
    await sync(student);
    expect((await stored())[0].organization_name).toBeNull();
  });

  it('merges results from several scopes', async () => {
    await insert('tracking_scopes', { scope_type: 'organization', scope_value: 'acme', is_active: true, created_at: now() });
    const student = await addStudent('alice', { display_name: 'Alice', last_synced_at: null });
    const requests = mockGitHub({ search: () => [searchItem(1)] });
    expect((await sync(student)).discovered).toBe(1);
    expect(requests.slice(0, 2)).toEqual(['is:pr author:alice', 'is:pr author:alice org:acme']);
    await db.query("DELETE FROM tracking_scopes WHERE scope_value = 'acme'");
  });
});

describe('later syncs', () => {
  it('reads recent activity with two days of overlap and updates without duplicates', async () => {
    const student = await addStudent('alice', { display_name: 'Alice', last_synced_at: '2026-12-10T12:00:00Z' });
    await addPullRequest(student.id, { pr_number: 1, status: 'OPEN', state: 'open', additions: 9 });
    const requests = mockGitHub({
      search: () => [searchItem(1, { state: 'closed', pull_request: { merged_at: '2026-12-11T00:00:00Z' } }), searchItem(2)],
      counts: () => failure(422),
    });
    expect(await sync(student)).toMatchObject({ status: 'SUCCESS', created: 1, updated: 1 });
    expect(requests[0]).toBe('is:pr author:alice updated:>=2026-12-08');
    // Search results lack code counts. The stored value must survive.
    expect(await stored('pr_number = 1')).toMatchObject([{ status: 'MERGED', additions: 9, base_branch: 'main' }]);
  });

  it('refreshes stored open pull requests that the search did not return', async () => {
    const student = await addStudent('alice', { display_name: 'Alice' });
    await addPullRequest(student.id, { pr_number: 1, status: 'OPEN', state: 'open' });
    mockGitHub({ pull: () => detail(1, { state: 'closed', merged_at: '2026-12-11T00:00:00Z' }) });
    await sync(student);
    expect(await stored()).toMatchObject([{ status: 'MERGED', additions: 30, review_comments: 2 }]);
  });

  it('follows a renamed repository without duplicating the pull request', async () => {
    const student = await addStudent('alice', { display_name: 'Alice' });
    await addPullRequest(student.id, { pr_number: 1, status: 'OPEN', state: 'open' });
    const renamed = { full_name: 'acme/new-name', owner: { login: 'acme', type: 'Organization' } };
    mockGitHub({
      search: () => [searchItem(1, { html_url: 'https://github.com/acme/new-name/pull/1', repository_url: 'https://github.test/repos/acme/new-name' })],
      pull: () => detail(1, { base: { ref: 'main', repo: renamed } }),
    });
    expect((await sync(student)).status).toBe('SUCCESS');
    expect(await stored()).toMatchObject([{ repository_full_name: 'acme/new-name' }]);
  });

  it.each([404, 410, 451])('keeps the last known state of a pull request that answers %i', async status => {
    const student = await addStudent('alice', { display_name: 'Alice', last_synced_at: now(-DAY) });
    await addPullRequest(student.id, { pr_number: 1, status: 'OPEN', state: 'open' });
    mockGitHub({ pull: () => failure(status) });
    expect((await sync(student)).status).toBe('SUCCESS');
    expect((await reload(student)).last_synced_at > student.last_synced_at).toBe(true);
    expect((await stored())[0].status).toBe('OPEN');
  });

  it('stays incomplete after a temporary failure, so the next run repeats it', async () => {
    const student = await addStudent('alice', { display_name: 'Alice' });
    await addPullRequest(student.id, { pr_number: 1, status: 'OPEN', state: 'open' });
    mockGitHub({ pull: () => failure(422) });
    expect((await sync(student)).status).toBe('PARTIAL');
    expect((await reload(student)).last_synced_at).toBe(student.last_synced_at);
  });
});

describe('code counts', () => {
  it('fills stored pull requests that still lack them', async () => {
    const student = await addStudent('alice', { display_name: 'Alice' });
    await addPullRequest(student.id, { pr_number: 1, base_branch: null });
    await addPullRequest(student.id, { pr_number: 2, additions: 5 });
    const requests = mockGitHub({ counts: ids => ids.map(() => counts(42)) });
    await sync(student);
    expect(requests.at(-1)).toBe('counts PR_1');
    expect((await stored()).map(pr => pr.additions)).toEqual([42, 5]);
  });

  it('never fails the sync', async () => {
    const student = await addStudent('alice', { display_name: 'Alice', last_synced_at: null });
    const requests = mockGitHub({
      search: () => Array.from({ length: 90 }, (_, index) => searchItem(index + 1)), counts: () => rateLimited(1800),
    });
    expect((await sync(student)).status).toBe('SUCCESS');
    expect(requests.filter(request => request.startsWith('counts'))).toHaveLength(1);
    expect(await stored()).toHaveLength(90);
  });

  it('is skipped without a token', async () => {
    vi.stubEnv('GITHUB_TOKEN', '');
    const requests = mockGitHub({ search: () => [searchItem(1)] });
    expect((await sync(await addStudent('alice', { display_name: 'Alice' }))).status).toBe('SUCCESS');
    expect(requests).toHaveLength(1);
  });
});

it('records why a sync failed', async () => {
  const student = await addStudent('alice', { display_name: 'Alice' });
  mockGitHub({ search: () => failure(401) });
  await expect(sync(student)).rejects.toThrow('GitHub rejected the sync token');
  expect(await db.query('SELECT status, is_complete, error_message FROM sync_logs'))
    .toEqual([{ status: 'FAILED', is_complete: false, error_message: expect.stringContaining('sync token') }]);
});

it('splits searches above the 1,000 result limit by date', async () => {
  const requests = mockGitHub({
    search: query => (query.includes('..') ? [searchItem(requests.length)] : { total_count: 1500, items: [] }),
  });
  const result = await searchScope(new GitHubClient(), 'alice', { scope_type: 'global', scope_value: '*' }, 'created', '2026-01-01', '2026-01-04');
  expect(result).toMatchObject({ complete: true });
  const open = await searchScope(new GitHubClient(), 'alice', { scope_type: 'global', scope_value: '*' }, 'created', '2026-01-01');
  expect(open.items).toHaveLength(2);
  const [first, second] = requests.slice(-2).map(query => /created:(.*)\.\.(.*)/.exec(query)!);
  expect(first[1]).toBe('2026-01-01');
  // The halves touch without a gap or an overlap.
  expect(Date.parse(second[1]) - Date.parse(first[2])).toBe(DAY);
});

it('marks a search incomplete when GitHub does, or when one day exceeds the limit', async () => {
  const scope = { scope_type: 'global', scope_value: '*' };
  mockGitHub({ search: () => ({ total_count: 1, incomplete_results: true, items: [searchItem(1)] }) });
  expect((await searchScope(new GitHubClient(), 'alice', scope, 'created')).complete).toBe(false);
  mockGitHub({ search: () => ({ total_count: 1200, items: [searchItem(1)] }) });
  expect((await searchScope(new GitHubClient(), 'alice', scope, 'created', '2026-01-01', '2026-01-01')).complete).toBe(false);
});
