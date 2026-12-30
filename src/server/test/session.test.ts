import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import * as cron from '@/app/api/cron/sync/route';
import * as session from '@/app/api/session/route';
import * as students from '@/app/api/students/route';
import { db } from '../db';
import { addStudent, call, reset } from './helpers';

const PASSWORD = 'river-stone-2026';
type Handler = Parameters<typeof call>[0];

beforeEach(async () => {
  await reset();
  vi.stubEnv('TEACHER_PASSWORD', PASSWORD);
});

/** Signs in and returns the cookie a browser would send back. */
async function signIn(password = PASSWORD, address = '203.0.113.5') {
  const response = await session.POST(new NextRequest('https://campusmerge.test/api/session', {
    method: 'POST', body: JSON.stringify({ password }), headers: { 'x-real-ip': address },
  }), { params: Promise.resolve({}) });
  const header = response.headers.get('set-cookie') ?? '';
  return { status: response.status, detail: (await response.json()).detail, header, cookie: header.split(';')[0] };
}
const status = async (handler: Handler, cookie?: string) =>
  (await call(handler, '/', { headers: cookie ? { cookie } : {} })).status;

it('refuses every route without a sign-in, except the ones meant for everyone', async () => {
  const routes = import.meta.glob<Record<string, unknown>>('/src/app/api/**/route.ts', { eager: true });
  const open: string[] = [];
  let refused = 0;
  for (const [file, handlers] of Object.entries(routes)) {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      if (!handlers[method]) continue;
      const { status, json } = await call(handlers[method] as Handler, '/', { method, params: { id: 1 } });
      if (status === 401 && json.detail === 'Sign in to continue.') refused++;
      else open.push(`${method} ${file.slice('/src/app'.length, -'/route.ts'.length)}`);
    }
  }
  expect(open.sort()).toEqual([
    'DELETE /api/session', 'GET /api/cron/sync', 'GET /api/dashboard/summary', 'GET /api/health', 'GET /api/issues',
    'GET /api/opportunities', 'GET /api/session', 'POST /api/session',
  ]);
  expect(refused).toBeGreaterThan(15);
  // The scheduled sync has its own secret, and a sign-in is no substitute for it.
  expect(await status(cron.GET, (await signIn()).cookie)).toBe(401);
});

it('opens the student pages after signing in and closes them after signing out', async () => {
  await addStudent('alice');
  expect((await call(session.GET, '/session')).json).toEqual({ access: 'signed-out' });
  const { status: code, header, cookie } = await signIn(` ${PASSWORD} `);
  expect(code).toBe(200);
  expect(header).toMatch(/HttpOnly/i);
  expect(header).toMatch(/SameSite=strict/i);
  expect(header).not.toContain(PASSWORD);
  expect(await status(students.GET, cookie)).toBe(200);
  expect((await call(session.GET, '/session', { headers: { cookie } })).json).toEqual({ access: 'signed-in' });
  const left = await session.DELETE(new NextRequest('https://campusmerge.test/api/session', { method: 'DELETE' }), { params: Promise.resolve({}) });
  expect(left.headers.get('set-cookie')).toMatch(/^campusmerge_session=;.*Max-Age=0/i);
});

it('rejects changed, expired and outdated cookies', async () => {
  const { cookie } = await signIn();
  const [name, value] = cookie.split('=');
  const [expires, signature] = value.split('.');
  for (const forged of ['', 'x', `${Number(expires) + 1}.${signature}`, `${expires}.`, `${expires}`, `.${signature}`]) {
    expect(await status(students.GET, `${name}=${forged}`)).toBe(401);
  }
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 86_400_000 });
  expect(await status(students.GET, cookie)).toBe(401);
  vi.useRealTimers();
  expect(await status(students.GET, cookie)).toBe(200);
  vi.stubEnv('TEACHER_PASSWORD', 'another-password');
  expect(await status(students.GET, cookie)).toBe(401);
});

it('limits wrong passwords per address, even when they arrive together', async () => {
  const guesses = await Promise.all(Array.from({ length: 14 }, (_, i) => signIn(`wrong-${i}`)));
  expect(guesses.filter(guess => guess.status === 401)).toHaveLength(10);
  expect(guesses.filter(guess => guess.status === 429)).toHaveLength(4);
  expect(guesses.every(guess => guess.header === '')).toBe(true);
  expect(await signIn()).toMatchObject({ status: 429, detail: 'Too many attempts. Try again in 15 minutes.' });
  expect((await signIn(PASSWORD, '203.0.113.6')).status).toBe(200);
  await db.query("UPDATE login_attempts SET attempted_at = attempted_at - INTERVAL '16 minutes'");
  expect((await signIn()).status).toBe(200);
  expect(await db.query('SELECT * FROM login_attempts')).toEqual([]);
});

it('limits guesses spread over many addresses', async () => {
  await db.query(`INSERT INTO login_attempts (address, attempted_at)
    SELECT 'address ' || n, timezone('UTC', now()) FROM generate_series(1, 100) AS n`);
  expect((await signIn('wrong')).status).toBe(429);
});

it('is open during development without a password, but never in production', async () => {
  vi.stubEnv('TEACHER_PASSWORD', '');
  expect((await call(session.GET, '/session')).json).toEqual({ access: 'open' });
  expect(await status(students.GET)).toBe(200);
  vi.stubEnv('NODE_ENV', 'production');
  for (const [password, problem] of [['', 'is not set'], ['short', 'is too short']]) {
    vi.stubEnv('TEACHER_PASSWORD', password);
    const { json } = await call(session.GET, '/session');
    expect(json.access).toBe('locked');
    expect(json.detail).toContain(problem);
    expect(await status(students.GET)).toBe(503);
    expect((await signIn(password || 'anything')).status).toBe(503);
  }
  vi.stubEnv('TEACHER_PASSWORD', PASSWORD);
  expect((await signIn()).header).toMatch(/; Secure/i);
});
