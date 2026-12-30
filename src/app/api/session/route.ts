import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { config } from '@/server/config';
import { db, now } from '@/server/db';
import { readBody, route } from '@/server/http';
import { HttpError } from '@/server/http-error';
import { endSession, readSession, sameSecret, startSession } from '@/server/session';
import type { Session } from '@/types/session';

export const dynamic = 'force-dynamic';

const WINDOW_MINUTES = 15;
const MAX_PER_ADDRESS = 10;
/** Covers guessing from many addresses at once. */
const MAX_IN_TOTAL = 100;

/** Vercel sets these headers itself, so a visitor there cannot choose the address. */
function addressOf(request: NextRequest) {
  const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0];
  return (address?.trim() || 'unknown').slice(0, 100);
}

/** Counts the attempt before the password is checked, so parallel guesses cannot slip past the limit. */
async function recordAttempt(address: string) {
  await db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(4751290)');
    await tx.query('DELETE FROM login_attempts WHERE attempted_at < $1', [now(-WINDOW_MINUTES * 60_000)]);
    const [attempts] = await tx.query(
      'SELECT count(*) AS total, count(*) FILTER (WHERE address = $1) AS own FROM login_attempts', [address]);
    if (attempts.own >= MAX_PER_ADDRESS || attempts.total >= MAX_IN_TOTAL) {
      throw new HttpError(429, `Too many attempts. Try again in ${WINDOW_MINUTES} minutes.`);
    }
    await tx.query('INSERT INTO login_attempts (address, attempted_at) VALUES ($1, $2)', [address, now()]);
  });
}

export const GET = route(async request => readSession(request), 'everyone');

const Credentials = z.object({ password: z.string().trim().min(1).max(500) });

export const POST = route(async request => {
  const { password } = await readBody(request, Credentials);
  const session = readSession(request);
  if (session.access === 'open') return session;
  if (session.access === 'locked') throw new HttpError(503, session.detail!);
  const address = addressOf(request);
  await recordAttempt(address);
  if (!sameSecret(password, config.teacherPassword)) throw new HttpError(401, 'That password is not correct.');
  await db.query('DELETE FROM login_attempts WHERE address = $1', [address]);
  return startSession(NextResponse.json({ access: 'signed-in' } satisfies Session));
}, 'everyone');

export const DELETE = route(async () => endSession(NextResponse.json({ access: 'signed-out' } satisfies Session)), 'everyone');
