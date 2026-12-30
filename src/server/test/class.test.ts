import { beforeEach, expect, it, vi } from 'vitest';
import * as member from '@/app/api/class/[id]/route';
import * as classList from '@/app/api/class/route';
import { refreshProfiles } from '../coding-profiles';
import { db, now } from '../db';
import { background, call, reset, runBackground } from './helpers';

// The pauses between requests would only slow the tests down.
vi.mock('../github', async original => ({ ...await original<object>(), sleep: async () => undefined }));

const ENTRY = { batch: 2025, uid: '101', name: 'Asha Verma', campus: 'HI-Tech', github: null, codeforces: null, leetcode: null, portfolio: null };
const save = (...students: object[]) => call(classList.POST, '/class', { method: 'POST', body: { students: students.map(entry => ({ ...ENTRY, ...entry })) } });
const list = async () => (await call(classList.GET, '/class')).json;

let codeforces: Record<string, { rating?: number; online: number; solved: string[] }>;
let leetcode: Record<string, [easy: number, medium: number, hard: number]>;
let requests: string[];

beforeEach(async () => {
  await reset();
  codeforces = {};
  leetcode = {};
  requests = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/problemset.problems')) return Response.json({ status: 'OK', result: { problems: Array.from({ length: 7 }, () => ({})) } });
    if (url.hostname === 'leetcode.com') {
      if (String(init!.body).includes('allQuestionsCount')) {
        return Response.json({ data: { allQuestionsCount: [['All', 9], ['Easy', 4], ['Medium', 3], ['Hard', 2]].map(([difficulty, count]) => ({ difficulty, count })) } });
      }
      const names = Object.values(JSON.parse(init!.body as string).variables as Record<string, string>);
      requests.push(`leetcode ${names.join()}`);
      return Response.json({ data: Object.fromEntries(names.flatMap((name, i) => [
        [`u${i}`, leetcode[name] ? {
          profile: { ranking: 1234 },
          submitStatsGlobal: { acSubmissionNum: ['Easy', 'Medium', 'Hard'].map((difficulty, level) => ({ difficulty, count: leetcode[name][level] })) },
        } : null],
        [`c${i}`, leetcode[name] ? { rating: 1511.6 } : null],
      ])) });
    }
    if (url.pathname.endsWith('/user.info')) {
      const names = url.searchParams.get('handles')!.split(';');
      requests.push(`info ${names.join()}`);
      const unknown = names.find(name => !codeforces[name]);
      if (unknown) return Response.json({ status: 'FAILED', comment: `handles: User with handle ${unknown} not found` }, { status: 400 });
      return Response.json({ status: 'OK', result: names.map(name => ({
        rating: codeforces[name].rating, maxRating: codeforces[name].rating, rank: codeforces[name].rating && 'pupil',
        lastOnlineTimeSeconds: codeforces[name].online,
      })) });
    }
    const name = url.searchParams.get('handle')!;
    requests.push(`status ${name}`);
    return Response.json({ status: 'OK', result: codeforces[name].solved.map(index => (
      { verdict: 'OK', problem: { contestId: 4, index, name: index } })) });
  }));
});
const refresh = () => refreshProfiles(Date.now() + 280_000);
const age = () => db.query('UPDATE class_members SET codeforces_checked_at = $1, leetcode_checked_at = $1', [now(-3_600_000)]);

it('reads usernames out of profile links and treats dashes as empty', async () => {
  expect((await save({
    github: 'https://github.com/asha-v/', codeforces: 'https://codeforces.com/profile/asha.v', leetcode: 'https://leetcode.com/u/Asha_V/', portfolio: 'asha.dev',
  }, { uid: '102', github: '-', codeforces: 'NA', leetcode: '#N/A', portfolio: '-' })).json).toEqual({ saved: 2 });
  const { students, waiting } = await list();
  expect(students[0]).toMatchObject({ github: 'asha-v', codeforces: 'asha.v', leetcode: 'Asha_V', portfolio: 'https://asha.dev/' });
  expect(students[1]).toMatchObject({ github: null, codeforces: null, leetcode: null, portfolio: null });
  expect(waiting).toBe(1);
});

it.each([
  { portfolio: 'javascript:alert(1)' }, { portfolio: 'data:text/html,x' }, { portfolio: 'my site' }, { leetcode: 'https://example.com/asha' }, { name: ' ' }, { uid: '' },
])('refuses %o', async entry => {
  expect((await save(entry)).status).toBe(422);
  expect((await list()).students).toEqual([]);
});

it('updates a student with the same UID, and forgets the results of a replaced username', async () => {
  leetcode = { old: [5, 3, 1] };
  codeforces = { asha: { rating: 1200, online: 1, solved: ['A', 'B', 'B'] } };
  await save({ codeforces: 'asha', leetcode: 'old' });
  await refresh();
  expect((await list()).students[0]).toMatchObject({
    leetcode_easy: 5, leetcode_medium: 3, leetcode_hard: 1, leetcode_rating: 1512, leetcode_rank: 1234,
    codeforces_rating: 1200, codeforces_title: 'pupil', codeforces_solved: 2,
  });
  await save({ name: 'Asha V', codeforces: 'Asha', leetcode: 'new' });
  const { students } = await list();
  expect(students).toHaveLength(1);
  expect(students[0]).toMatchObject({ name: 'Asha V', codeforces_solved: 2, leetcode_found: null, leetcode_easy: null, leetcode_rank: null });
});

it('keeps going past unknown usernames and marks them', async () => {
  leetcode = { b: [1, 0, 0] };
  codeforces = { b: { online: 1, solved: [] } };
  await save({ uid: '1', codeforces: 'a', leetcode: 'a' }, { uid: '2', codeforces: 'B', leetcode: 'B' });
  await refresh();
  const { students, waiting } = await list();
  expect(students.map((student: Record<string, unknown>) => [student.codeforces_found, student.leetcode_found])).toEqual([[false, false], [true, true]]);
  expect(students[1]).toMatchObject({ codeforces_rating: null, codeforces_solved: 0 });
  expect(waiting).toBe(0);
});

it('counts solved problems again only after the student was online', async () => {
  codeforces = { asha: { rating: 1200, online: 1, solved: ['A'] } };
  await save({ codeforces: 'asha' });
  await refresh();
  await refresh();
  expect(requests).toEqual(['info asha', 'status asha']);
  await age();
  await refresh();
  expect(requests.slice(2)).toEqual(['info asha']);
  codeforces.asha = { rating: 1250, online: 2, solved: ['A', 'C'] };
  await age();
  await refresh();
  expect((await list()).students[0]).toMatchObject({ codeforces_rating: 1250, codeforces_solved: 2 });
});

it('keeps results through an outage and then leaves the site alone for a while', async () => {
  leetcode = { asha: [5, 3, 1] };
  await save({ leetcode: 'asha' });
  await refresh();
  await age();
  const working = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async () => new Response('<html>', { status: 503 }));
  await refresh();
  const calls = vi.mocked(fetch).mock.calls.length;
  vi.mocked(fetch).mockImplementation(working);
  await refresh();
  expect(vi.mocked(fetch).mock.calls).toHaveLength(calls);
  expect((await list()).students[0].leetcode_easy).toBe(5);
});

it('counts the questions on each site once a day, and carries on when that fails', async () => {
  leetcode = { asha: [5, 3, 1] };
  await save({ leetcode: 'asha' });
  expect((await list()).questions).toEqual({ leetcode: null, codeforces: null });
  const working = vi.mocked(fetch).getMockImplementation()!;
  let counted = 0;
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    if (String(input).includes('problemset.problems')) return new Response('busy', { status: 503 });
    if (String(init?.body).includes('allQuestionsCount')) counted++;
    return working(input, init);
  });
  await refresh();
  await refresh();
  const { questions, students } = await list();
  expect(questions).toEqual({ leetcode: { easy: 4, medium: 3, hard: 2 }, codeforces: null });
  expect(students[0].leetcode_easy).toBe(5);
  expect(counted).toBe(1);
  await db.query('UPDATE feeds SET next_check_at = $1', [now(-1000)]);
  vi.mocked(fetch).mockImplementation(working);
  await refresh();
  expect((await list()).questions.codeforces).toEqual({ total: 7 });
});

it('counts the questions even when every result is still fresh', async () => {
  leetcode = { asha: [5, 3, 1] };
  await save({ leetcode: 'asha' });
  await runBackground();
  await db.query('DELETE FROM feeds');
  expect((await list()).questions.leetcode).toBeNull();
  await runBackground();
  expect((await list()).questions).toEqual({ leetcode: { easy: 4, medium: 3, hard: 2 }, codeforces: { total: 7 } });
  expect(background).toHaveLength(0);
});

it('never asks a site twice at the same time', async () => {
  leetcode = { asha: [5, 3, 1] };
  await save({ leetcode: 'asha' });
  await Promise.all([refresh(), refresh(), refresh()]);
  expect(requests).toEqual(['leetcode asha']);
});

it('removes a student', async () => {
  await save({});
  const [{ id }] = (await list()).students;
  expect((await call(member.DELETE, `/class/${id}`, { method: 'DELETE', params: { id } })).status).toBe(200);
  expect((await list()).students).toEqual([]);
  expect((await call(member.DELETE, `/class/${id}`, { method: 'DELETE', params: { id } })).status).toBe(404);
});
