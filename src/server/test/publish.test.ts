import { beforeEach, expect, it, vi } from 'vitest';
import * as publish from '@/app/api/publish/route';
import { db, now } from '../db';
import { addPullRequest, addStudent, background, call, insert, reset } from './helpers';

const KEY = 'k'.repeat(40);
const member = (uid: string, name: string, changes = {}) =>
  ({ batch: 2025, uid, name, campus: 'HI-Tech', github: null, codeforces: null, leetcode: null, portfolio: null, ...changes });
const student = (github_username: string, changes = {}) => ({ github_username, github_user_id: null, display_name: null, is_active: true, ...changes });

const receive = (body: object, preview = false) => call(publish.PUT, `/publish?preview=${preview}`, { method: 'PUT', body });
const names = async (table: string, column: string) => (await db.query(`SELECT ${column} AS name FROM ${table} ORDER BY ${column}`)).map(row => row.name);

beforeEach(reset);

it('makes the live lists equal to the local ones, and keeps results and pull requests', async () => {
  await insert('class_members', { ...member('1', 'Asha', { leetcode: 'asha' }), leetcode_found: true, leetcode_easy: 5, leetcode_checked_at: now() });
  await insert('class_members', member('2', 'Bela'));
  const kept = await addStudent('Asha-1', { display_name: 'Asha', last_synced_at: now() });
  await addPullRequest(kept.id);
  await addStudent('bela');
  const lists = {
    class: [member('1', 'Asha Verma', { leetcode: 'asha' }), member('3', 'Chen')],
    students: [student('asha-1', { github_user_id: 42 }), student('chen', { display_name: 'Chen' })],
  };
  const changes = { class: { added: 1, changed: 1, removed: ['Bela'] }, students: { added: 1, changed: 0, removed: ['bela'] } };

  expect((await receive(lists, true)).json).toEqual(changes);
  expect(await names('class_members', 'name')).toEqual(['Asha', 'Bela']);
  expect(await names('students', 'github_username')).toEqual(['Asha-1', 'bela']);
  expect(background).toHaveLength(0);

  expect((await receive(lists)).json).toEqual(changes);
  expect(await db.query('SELECT name, leetcode_easy FROM class_members ORDER BY name')).toEqual([{ name: 'Asha Verma', leetcode_easy: 5 }, { name: 'Chen', leetcode_easy: null }]);
  expect(await db.query('SELECT id, github_username, display_name FROM students ORDER BY github_username'))
    .toEqual([{ id: kept.id, github_username: 'Asha-1', display_name: 'Asha' }, { id: expect.any(Number), github_username: 'chen', display_name: 'Chen' }]);
  expect(await db.query('SELECT student_id FROM pull_requests')).toEqual([{ student_id: kept.id }]);
  // Only the new student is due.
  expect(await db.query('SELECT s.github_username, j.job_type FROM sync_jobs j JOIN students s ON s.id = j.student_id')).toEqual([{ github_username: 'chen', job_type: 'full_sync' }]);
  expect(background).not.toHaveLength(0);

  const nothing = { added: 0, changed: 0, removed: [] };
  expect((await receive(lists)).json).toEqual({ class: nothing, students: nothing });
});

it('recognizes a renamed account, and replaces a reused username', async () => {
  const renamed = await addStudent('old-name', { github_user_id: 7 });
  await addStudent('taken', { github_user_id: 8 });
  const { json } = await receive({ class: [], students: [student('new-name', { github_user_id: 7, is_active: false }), student('taken', { github_user_id: 9 })] });
  expect(json.students).toEqual({ added: 1, changed: 1, removed: ['taken'] });
  expect(await db.query('SELECT github_user_id, is_active FROM students ORDER BY github_user_id'))
    .toEqual([{ github_user_id: 7, is_active: false }, { github_user_id: 9, is_active: true }]);
  expect(await db.query('SELECT id FROM students WHERE github_user_id = 7')).toEqual([{ id: renamed.id }]);
});

it('never empties a list, and refuses unusable ones', async () => {
  await insert('class_members', member('1', 'Asha'));
  await addStudent('asha');
  expect((await receive({ class: [], students: [] })).json.class.removed).toEqual([]);
  expect((await receive({ class: [member('1', 'Asha', { portfolio: 'javascript:alert(1)' })], students: [] })).status).toBe(422);
  expect((await receive({ class: [] })).status).toBe(422);
  expect(await names('class_members', 'name')).toEqual(['Asha']);
  expect(await names('students', 'github_username')).toEqual(['asha']);
});

it('sends the lists with the key, and explains every failure', async () => {
  const send = () => call(publish.POST, '/publish?preview=true', { method: 'POST' });
  expect(await send()).toMatchObject({ status: 503, json: { detail: expect.stringContaining('Set LIVE_URL and PUBLISH_KEY') } });
  vi.stubEnv('PUBLISH_KEY', KEY);
  vi.stubEnv('LIVE_URL', 'http://class.example');
  expect((await send()).status).toBe(503);
  vi.stubEnv('LIVE_URL', 'https://class.example');
  await insert('class_members', member('1', 'Asha'));
  await addStudent('asha', { github_user_id: 42, display_name: 'Asha' });

  let live = async (_url: URL, _init: RequestInit) => Response.json({ class: {}, students: {} });
  vi.stubGlobal('fetch', vi.fn((url: URL, init: RequestInit) => live(url, init)));
  expect((await send()).json).toEqual({ class: {}, students: {} });
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(String(url)).toBe('https://class.example/api/publish?preview=true');
  expect(init).toMatchObject({ method: 'PUT', redirect: 'error', headers: { authorization: `Bearer ${KEY}` } });
  // The live site accepts exactly what was sent.
  expect((await receive(JSON.parse(init!.body as string), true)).json).toEqual({
    class: { added: 0, changed: 0, removed: [] }, students: { added: 0, changed: 0, removed: [] },
  });

  live = async () => Response.json({ detail: 'This site is read-only.' }, { status: 403 });
  expect(await send()).toMatchObject({ status: 502, json: { detail: expect.stringContaining('PUBLISH_KEY must be the same') } });
  live = async () => new Response('<html>', { status: 404 });
  expect((await send()).json.detail).toBe('The live site answered: HTTP 404');
  live = async () => { throw new TypeError(`fetch failed ${KEY}`); };
  const { status, text } = await send();
  expect(status).toBe(502);
  expect(text).not.toContain(KEY);
});
