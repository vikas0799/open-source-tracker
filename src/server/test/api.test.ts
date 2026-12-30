import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as cron from '@/app/api/cron/sync/route';
import * as activity from '@/app/api/dashboard/activity/route';
import * as board from '@/app/api/dashboard/leaderboard/route';
import * as summary from '@/app/api/dashboard/summary/route';
import * as health from '@/app/api/health/route';
import * as pulls from '@/app/api/pull-requests/route';
import * as csv from '@/app/api/reports/csv/route';
import * as scope from '@/app/api/scopes/[id]/route';
import * as scopes from '@/app/api/scopes/route';
import * as statistics from '@/app/api/students/[id]/statistics/route';
import * as student from '@/app/api/students/[id]/route';
import * as sync from '@/app/api/students/[id]/sync/route';
import * as students from '@/app/api/students/route';
import * as syncAll from '@/app/api/sync-all/route';
import * as job from '@/app/api/sync-jobs/[id]/route';
import { db, now } from '../db';
import {
  addPullRequest, addStudent, background, call, DAY, failure, HOUR, mockGitHub, rateLimited, reset, runBackground, searchItem,
} from './helpers';

beforeEach(reset);

const profile = (login: string) => ({ login, id: 42, name: 'Alice Doe', html_url: `https://github.com/${login}` });

describe('students', () => {
  it('adds a student, syncs in the background and reports the job', async () => {
    mockGitHub({ other: () => profile('Alice'), search: () => [searchItem(1)] });
    const created = await call(students.POST, '/students', { body: { github_username: ' alice ' } });
    expect(created).toMatchObject({ status: 201, json: { github_username: 'Alice', display_name: 'Alice Doe', total_prs: 0 } });
    const params = { id: created.json.sync_job_id };
    expect((await call(job.GET, '/sync-jobs/1', { params })).json.status).toBe('pending');
    await runBackground();
    expect((await call(job.GET, '/sync-jobs/1', { params })).json).toEqual({ id: params.id, student_id: created.json.id, status: 'completed' });
    expect((await call(student.GET, '/students/1', { params: { id: created.json.id } })).json.total_prs).toBe(1);
  });

  it('rejects duplicates, unknown accounts and invalid input', async () => {
    await addStudent('Alice');
    mockGitHub();
    const add = (body: unknown) => call(students.POST, '/students', { body });
    expect(await add({ github_username: 'ALICE' })).toMatchObject({ status: 400, json: { detail: expect.stringContaining('already exists') } });
    expect(await add({ github_username: 'ghost' })).toMatchObject({ status: 404, json: { detail: expect.stringContaining('ghost') } });
    expect((await add({ github_username: '  ' })).status).toBe(422);
    expect((await add({})).status).toBe(422);
    // The account was renamed on GitHub to a name that is already listed.
    mockGitHub({ other: () => profile('Alice') });
    expect((await add({ github_username: 'old-alice' })).status).toBe(400);
    expect(background).toHaveLength(0);
  });

  it('adds a student even while GitHub is rate limited', async () => {
    mockGitHub({ other: () => rateLimited(1800) });
    const { status, json } = await call(students.POST, '/students', { body: { github_username: 'alice', display_name: 'Al' } });
    expect([status, json.display_name, json.profile_url]).toEqual([201, 'Al', 'https://github.com/alice']);
  });

  it('searches, filters and pages through the list', async () => {
    for (const [name, changes] of [['sam-lee', { display_name: 'Sam Lee' }], ['x100', { display_name: '100% Sam' }], ['zed', { is_active: false }]] as const) {
      await addStudent(name, changes);
    }
    const names = async (query: string) =>
      (await call(students.GET, `/students?${query}`)).json.items.map((item: { github_username: string }) => item.github_username).sort();
    expect(await names('q=SAM')).toEqual(['sam-lee', 'x100']);
    expect(await names('q=100%25')).toEqual(['x100']);
    expect(await names('is_active=false')).toEqual(['zed']);
    expect((await call(students.GET, '/students?limit=2&page=2')).json).toMatchObject({ total: 3, pages: 2, items: [{}] });
    for (const query of ['limit=0', 'limit=101', 'page=x', 'is_active=maybe']) {
      expect((await call(students.GET, `/students?${query}`)).status).toBe(422);
    }
  });

  it('updates, archives and deletes', async () => {
    const { id } = await addStudent('alice', { display_name: 'Alice' });
    await addPullRequest(id);
    const params = { id };
    expect((await call(student.PATCH, '/', { params, method: 'PATCH', body: { is_active: false } })).json)
      .toMatchObject({ is_active: false, display_name: 'Alice', total_prs: 1 });
    await call(student.PATCH, '/', { params, method: 'PATCH', body: { is_active: true, display_name: 'A' } });
    await call(student.DELETE, '/students/1?hard_delete=false', { params, method: 'DELETE' });
    expect((await call(student.GET, '/', { params })).json).toMatchObject({ is_active: false, display_name: 'A' });
    await call(student.DELETE, '/students/1', { params, method: 'DELETE' });
    expect((await call(student.GET, '/', { params })).status).toBe(404);
    expect(await db.query('SELECT id FROM pull_requests')).toEqual([]);
  });

  it('answers 404 for unknown students and 422 for invalid ids', async () => {
    for (const handler of [student.GET, statistics.GET, sync.POST, student.DELETE]) {
      expect((await call(handler, '/', { params: { id: 999 } })).status).toBe(404);
      expect((await call(handler, '/', { params: { id: 'abc' } })).status).toBe(422);
      expect((await call(handler, '/', { params: { id: '99999999999' } })).status).toBe(422);
    }
  });
});

describe('sync jobs', () => {
  it('returns the same job for repeated clicks', async () => {
    const { id } = await addStudent('alice');
    const first = await call(sync.POST, '/', { params: { id }, method: 'POST' });
    const second = await call(sync.POST, '/', { params: { id }, method: 'POST' });
    expect(first.json).toMatchObject({ status: 'QUEUED', job_id: second.json.job_id });
  });

  it('explains a rejected token, but never shows other internal errors', async () => {
    const { id } = await addStudent('alice');
    const outcome = async (status: number) => {
      mockGitHub({ search: () => failure(status) });
      const { json } = await call(sync.POST, '/', { params: { id }, method: 'POST' });
      await runBackground();
      return (await call(job.GET, '/', { params: { id: json.job_id } })).json;
    };
    expect(await outcome(401)).toMatchObject({ status: 'failed', detail: expect.stringContaining('sync token') });
    expect(await outcome(422)).toEqual({ id: expect.any(Number), student_id: id, status: 'failed' });
  });

  it('starts waiting work again while a teacher polls', async () => {
    const { id } = await addStudent('alice');
    mockGitHub();
    const { json } = await call(sync.POST, '/', { params: { id }, method: 'POST' });
    background.length = 0; // the first function stopped before doing anything
    await call(job.GET, '/', { params: { id: json.job_id } });
    expect(background).toHaveLength(1);
    await runBackground();
    await call(job.GET, '/', { params: { id: json.job_id } });
    expect(background).toHaveLength(0);
  });

  it('queues every active student', async () => {
    await Promise.all(['a', 'b'].map(name => addStudent(name)));
    await addStudent('archived', { is_active: false });
    mockGitHub();
    expect((await call(syncAll.POST, '/sync-all', { method: 'POST' })).json).toMatchObject({ queued_count: 2 });
    await runBackground();
    expect(await db.query("SELECT count(*) AS done FROM sync_jobs WHERE status = 'completed'")).toEqual([{ done: 2 }]);
  });
});

describe('scheduled sync', () => {
  const secret = 'a-long-random-secret';
  const run = (authorization?: string, query = '') =>
    call(cron.GET, `/cron/sync${query}`, { headers: authorization ? { authorization } : {} });

  it('requires the secret, and stays closed when none is set', async () => {
    expect((await run('Bearer ')).status).toBe(401);
    vi.stubEnv('CRON_SECRET', secret);
    for (const header of [undefined, 'Bearer wrong', `Bearer ${secret}x`, secret]) expect((await run(header)).status).toBe(401);
    expect(background).toHaveLength(0);
  });

  it('syncs only students who are due', async () => {
    vi.stubEnv('CRON_SECRET', secret);
    await addStudent('recent');
    await addStudent('due', { last_synced_at: now(-5 * HOUR) });
    const requests = mockGitHub();
    expect(await run(`Bearer ${secret}`)).toMatchObject({ status: 202, json: { queued: 1 } });
    await runBackground();
    expect(requests.filter(request => request.startsWith('is:pr'))).toEqual([expect.stringContaining('author:due')]);
  });

  it('hands over to another run when time runs out, up to a limit', async () => {
    vi.stubEnv('CRON_SECRET', secret);
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'class.example');
    vi.stubEnv('VERCEL_AUTOMATION_BYPASS_SECRET', 'bypass');
    await Promise.all(['a', 'b'].map(name => addStudent(name, { last_synced_at: now(-DAY) })));
    const follow: [string, RequestInit][] = [];
    const slow = async (query: string) => {
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
      mockGitHub({ search: () => { vi.setSystemTime(Date.now() + 260_000); return []; } });
      const github = fetch;
      vi.stubGlobal('fetch', vi.fn(async (url: URL, init: RequestInit) => {
        if (url.toString().includes('/api/cron/')) { follow.push([url.toString(), init]); return new Response(null, { status: 202 }); }
        return github(url, init);
      }));
      await run(`Bearer ${secret}`, query);
      await runBackground();
      vi.useRealTimers();
    };
    await slow('');
    expect(follow).toHaveLength(1);
    expect(follow[0][0]).toBe('https://class.example/api/cron/sync?run=2');
    expect(follow[0][1].headers).toEqual({ authorization: `Bearer ${secret}`, 'x-vercel-protection-bypass': 'bypass' });
    await slow('?run=2');
    expect(follow).toHaveLength(1); // the queue is empty
    expect((await run(`Bearer ${secret}`, '?run=9')).status).toBe(422);
  });
});

describe('dashboard', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T06:00:00Z') });
    const a = await addStudent('alice');
    const b = await addStudent('bob', { display_name: 'Bob' });
    const archived = await addStudent('archived', { is_active: false });
    await addPullRequest(a.id, { created_at_github: '2026-12-29T18:30:00Z', additions: 10 }); // midnight in India
    await addPullRequest(a.id, { created_at_github: '2026-12-29T18:29:59Z', status: 'CLOSED_UNMERGED' }); // the day before
    await addPullRequest(b.id, { created_at_github: '2026-01-05T00:00:00Z', status: 'OPEN', repository_name: 'lib' });
    await addPullRequest(archived.id);
  });

  it('counts active students within the local day', async () => {
    expect((await call(summary.GET, '/?date_range=today&compact=true')).json).toEqual({
      total_students: 2, total_prs: 1, merged_prs: 1, open_prs: 0, closed_unmerged_prs: 0, merge_percentage: 100,
    });
    expect((await call(summary.GET, '/')).json).toMatchObject({
      total_prs: 3, merge_percentage: 33.3, prs_today: 1, total_repositories: 2, total_additions: 10,
    });
  });

  it('ranks students and keeps those without pull requests', async () => {
    const { json } = await call(board.GET, '/?date_range=this_month');
    expect(json).toMatchObject([
      { github_username: 'alice', display_name: 'alice', total_prs: 2, merged_prs: 1, prs_today: 1 },
      { github_username: 'bob', display_name: 'Bob', total_prs: 0, merge_percentage: 0 },
    ]);
  });

  it('groups activity by local hour, day and month', async () => {
    const timeline = async (query: string) => (await call(activity.GET, `/?${query}`)).json.timeline as { date: string; created: number }[];
    const today = await timeline('date_range=today');
    expect([today.length, today[0]]).toEqual([24, { date: '00:00', created: 1, merged: 1, closed_unmerged: 0 }]);
    const week = await timeline('date_range=this_week');
    expect(week.map(day => `${day.date} ${day.created}`).slice(0, 3)).toEqual(['Mon (12-28) 0', 'Tue (12-29) 1', 'Wed (12-30) 1']);
    expect(await timeline('date_range=this_month')).toHaveLength(31);
    const year = await timeline('date_range=this_year');
    expect([year.length, year[0].created, year[11].created]).toEqual([12, 1, 2]);
    expect((await timeline('')).map(month => month.date)).toEqual(['2026-01', '2026-12']);
    expect(await timeline('days=3')).toMatchObject([{ date: '2026-12-28' }, { date: '2026-12-29' }, { date: '2026-12-30' }]);
  });

  it('lists pull requests with filters', async () => {
    const list = async (query: string) => (await call(pulls.GET, `/?${query}`)).json;
    expect(await list('limit=2')).toMatchObject({ total: 4, total_pages: 2, limit: 2 });
    expect((await list('repository=ACME/LIB')).items).toMatchObject([{ status: 'OPEN', created_at_github: '2026-01-05T00:00:00Z' }]);
    expect((await list('status=merged&date_range=today')).total).toBe(2);
    expect((await list('sort_by=id;DROP TABLE students')).total).toBe(4);
  });
});

it('exports CSV with quoting and stable paging', async () => {
  const { id } = await addStudent('alice', { display_name: 'Doe, Alice' });
  // More than one page of rows that share a creation time.
  await db.query(
    `INSERT INTO pull_requests SELECT nextval('pull_requests_id_seq'), 10000 + n, 'N' || n, $1, 'acme/app', 'acme', 'app', NULL,
       10000 + n, 'Say "hi"', 'https://x', 'closed', 'MERGED', FALSE, 'alice', NULL, $2::timestamp, NULL, NULL, $2::timestamp,
       NULL, NULL, NULL, 1, 2, 3, 4, 5, 6, $2::timestamp FROM generate_series(1, 1500) n`, [id, '2026-12-01T10:00:00Z']);
  const { text } = await call(csv.GET, `/?student_id=${id}`);
  const lines = text.trimEnd().split('\r\n');
  expect(lines).toHaveLength(1501);
  expect(new Set(lines).size).toBe(1501);
  expect(lines[1]).toBe('11500,"Doe, Alice",alice,acme/app,,11500,"Say ""hi""",MERGED,closed,No,2026-12-01T10:00:00,2026-12-01T10:00:00,,,1,2,3,4,https://x');
});

it('manages tracking scopes', async () => {
  const add = (scope_type: string, scope_value: string) => call(scopes.POST, '/scopes', { body: { scope_type, scope_value } });
  const created = await add('Repository', 'acme/app');
  expect(created).toMatchObject({ status: 201, json: { scope_type: 'repository', url: 'https://github.com/acme/app', is_active: true } });
  for (const [type, value] of [['repository', 'ACME/App'], ['repository', 'no-slash'], ['team', 'x']]) expect((await add(type, value)).status).toBe(400);
  const params = { id: created.json.id };
  expect((await call(scope.PATCH, '/', { params, method: 'PATCH', body: { is_active: false } })).json.is_active).toBe(false);
  expect((await call(scope.DELETE, '/', { params, method: 'DELETE' })).status).toBe(200);
  const [global] = (await call(scopes.GET, '/scopes')).json;
  expect((await call(scope.DELETE, '/', { params: { id: global.id }, method: 'DELETE' })).status).toBe(400);
});

it('hides internal errors', async () => {
  expect((await call(health.GET, '/health')).json).toMatchObject({ status: 'ok', database: 'ok' });
  vi.spyOn(db, 'query').mockRejectedValue(new Error('password authentication failed for user "owner"'));
  for (const handler of [health.GET, students.GET]) expect((await call(handler, '/')).text).not.toContain('owner');
  expect((await call(students.GET, '/students')).status).toBe(500);
});
