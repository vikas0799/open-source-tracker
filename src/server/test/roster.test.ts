import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { GET as syncStatus } from '@/app/api/sync-status/route';
import { db } from '../db';
import { GitHubClient } from '../github';
import { importRoster } from '../roster';
import { syncStudent } from '../sync';
import { addStudent, background, failure, mockGitHub, reset, runBackground } from './helpers';

beforeEach(reset);

const usernames = async () => (await db.query('SELECT github_username FROM students ORDER BY id')).map(row => row.github_username);

it('adds new students in order with one sync each, and leaves existing ones alone', async () => {
  const known = await addStudent('Bala', { display_name: 'Bala from the app' });
  const file = [
    { github_username: 'zoya-1' }, { name: 'asha', github_username: 'X-Asha' }, { github_username: 'bala' }, { github_username: 'Chen' },
  ];
  await Promise.all([importRoster(db, file), importRoster(db, file)]);
  expect(await usernames()).toEqual(['Bala', 'X-Asha', 'Chen', 'zoya-1']);
  expect(await db.query('SELECT display_name FROM students WHERE id = $1', [known.id])).toEqual([{ display_name: 'Bala from the app' }]);
  expect(await db.query('SELECT status, job_type, count(*) AS total FROM sync_jobs GROUP BY status, job_type'))
    .toEqual([{ status: 'pending', job_type: 'full_sync', total: 3 }]);
});

it('does not bring back a deleted student, but adds later additions to the file', async () => {
  const file = [{ github_username: 'asha' }];
  await importRoster(db, file);
  await db.query('DELETE FROM students');
  await importRoster(db, [...file, { github_username: 'bala' }]);
  expect(await usernames()).toEqual(['bala']);
});

it('resumes waiting syncs when the Students page asks for their status', async () => {
  const get = () => syncStatus(new NextRequest('https://campusmerge.test/api/sync-status'), { params: Promise.resolve({}) });
  await get();
  expect(background).toHaveLength(0);
  await importRoster(db, [{ name: 'Asha', github_username: 'asha' }]);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ total_count: 0, items: [] })));
  expect((await (await get()).json()).queue.pending).toBe(1);
  await runBackground();
  expect((await (await get()).json()).queue).toEqual({ pending: 0, running: 0, failed: 0 });
});

it('takes a missing name from GitHub, once, and never replaces one from the app', async () => {
  await importRoster(db, [{ github_username: 'asha' }, { github_username: 'bala' }, { github_username: 'gone' }]);
  await addStudent('chen', { display_name: 'Chen from the app' });
  const names = async () => (await db.query('SELECT display_name FROM students ORDER BY github_username')).map(row => row.display_name);
  const requests = mockGitHub({
    other: url => url.pathname === '/users/gone' ? failure(404) : { login: 'x', id: 1, name: url.pathname === '/users/asha' ? ' Asha V ' : null },
  });
  const client = new GitHubClient();
  for (const { id } of await db.query('SELECT id FROM students ORDER BY id')) {
    expect((await syncStudent(id, client, true)).status).toBe('SUCCESS');
    await syncStudent(id, client);
  }
  expect(await names()).toEqual(['Asha V', 'bala', 'Chen from the app', null]);
  const lookups = requests.filter(request => request.startsWith('/users/'));
  expect(lookups).toEqual(['/users/asha', '/users/bala', '/users/gone', '/users/gone']);
});

it('has a valid student file with usernames only, because the repository is public', () => {
  const file: object[] = JSON.parse(readFileSync('data/students.json', 'utf8'));
  const names = file.map(student => {
    expect(Object.keys(student)).toEqual(['github_username']);
    const { github_username: username } = student as { github_username: string };
    expect(username).toMatch(/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i);
    return username.toLowerCase();
  });
  expect(new Set(names).size).toBe(names.length);
});
