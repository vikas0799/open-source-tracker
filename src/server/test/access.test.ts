import { beforeEach, expect, it, vi } from 'vitest';
import * as classList from '@/app/api/class/route';
import * as cron from '@/app/api/cron/sync/route';
import * as students from '@/app/api/students/route';
import * as syncAll from '@/app/api/sync-all/route';
import { addStudent, call, insert, reset } from './helpers';

const KEY = 'k'.repeat(40);
type Handler = Parameters<typeof call>[0];
const change = async (headers: Record<string, string> = {}) => (await call(syncAll.POST, '/sync-all', { method: 'POST', headers })).status;

beforeEach(reset);

it('refuses every change on the deployed site, and leaves reading open', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('PUBLISH_KEY', KEY);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([])));
  const routes = import.meta.glob<Record<string, unknown>>('/src/app/api/**/route.ts', { eager: true });
  const allowed: string[] = [];
  const refused: string[] = [];
  for (const [file, handlers] of Object.entries(routes)) {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      if (!handlers[method]) continue;
      const { status } = await call(handlers[method] as Handler, '/', { method, params: { id: 1 } });
      expect(status).not.toBe(500);
      (status === 403 ? refused : allowed).push(`${method} ${file.slice('/src/app'.length, -'/route.ts'.length)}`);
    }
  }
  // Asking the assistant only reads.
  expect(allowed.filter(name => !name.startsWith('GET '))).toEqual(['POST /api/assistant']);
  expect(refused.sort()).toEqual([
    'DELETE /api/class/[id]', 'DELETE /api/scopes/[id]', 'DELETE /api/students/[id]', 'PATCH /api/scopes/[id]', 'PATCH /api/students/[id]',
    'POST /api/class', 'POST /api/publish', 'POST /api/scopes', 'POST /api/students', 'POST /api/students/[id]/sync', 'POST /api/sync-all',
    'PUT /api/publish',
  ]);
  // The scheduled sync has its own secret.
  expect((await call(cron.GET, '/cron/sync', { headers: { authorization: `Bearer ${KEY}` } })).status).toBe(401);
});

it('accepts changes on the deployed site only with the full key', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  for (const key of ['', 'short', KEY]) {
    vi.stubEnv('PUBLISH_KEY', key);
    for (const authorization of ['', 'Bearer ', 'Bearer short', KEY, `Bearer ${KEY.slice(1)}`]) expect(await change({ authorization })).toBe(403);
  }
  expect(await change({ authorization: `Bearer ${KEY}` })).toBe(200);
});

it('accepts changes during development only from this computer', async () => {
  for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000', 'LOCALHOST']) expect(await change({ host })).toBe(200);
  for (const origin of ['http://localhost:3000', 'https://localhost:3000']) expect(await change({ origin })).toBe(200);
  // The same Wi-Fi, a domain that points at this computer, and other websites open in the same browser.
  for (const host of ['192.168.1.5:3000', 'localhost.evil.example', 'evil.example:3000']) expect(await change({ host })).toBe(403);
  for (const origin of ['https://evil.example', 'http://localhost:4000', 'null']) expect(await change({ origin })).toBe(403);
  expect((await call(students.GET, '/students', { headers: { host: '192.168.1.5:3000' } })).status).toBe(200);
});

it('shows visitors names and results, but no university IDs', async () => {
  await insert('class_members', { batch: 2025, uid: '24BCS1', name: 'Asha' });
  await addStudent('asha');
  const list = async (headers: Record<string, string> = {}) => (await call(classList.GET, '/class', { headers })).json.students;
  expect(await list()).toMatchObject([{ name: 'Asha', uid: '24BCS1' }]);
  vi.stubEnv('NODE_ENV', 'production');
  const [visitor] = await list();
  expect(visitor).toMatchObject({ name: 'Asha', batch: 2025 });
  expect(visitor).not.toHaveProperty('uid');
});
