import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import type { Session } from '@/types/session';
import { config } from './config';
import { HttpError } from './http-error';

const COOKIE = 'campusmerge_session';
const LIFETIME_SECONDS = 30 * 86_400;
const MIN_LENGTH = 12;

const inProduction = () => process.env.NODE_ENV === 'production';

/** Compares without revealing, through its timing, how much of the value was right. */
export function sameSecret(received: string, expected: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(received), digest(expected));
}

/** Signed with the password itself, so changing the password signs everyone out. */
const sign = (expires: string) =>
  createHmac('sha256', config.teacherPassword).update(`campusmerge-session:${expires}`).digest('base64url');

function signedIn(request: NextRequest) {
  const [expires, signature = ''] = (request.cookies.get(COOKIE)?.value ?? '').split('.');
  return Number(expires) * 1000 > Date.now() && sameSecret(signature, sign(expires));
}

/** What this visitor may see. Without a password, only a local development server is open. */
export function readSession(request: NextRequest): Session {
  const password = config.teacherPassword;
  if (!password && !inProduction()) return { access: 'open' };
  if (password.length < MIN_LENGTH) {
    const problem = password ? 'is too short' : 'is not set';
    return { access: 'locked', detail: `TEACHER_PASSWORD ${problem}. Use at least ${MIN_LENGTH} characters, then redeploy.` };
  }
  return { access: signedIn(request) ? 'signed-in' : 'signed-out' };
}

export function requireTeacher(request: NextRequest) {
  const { access, detail } = readSession(request);
  if (access === 'locked') throw new HttpError(503, detail!);
  if (access === 'signed-out') throw new HttpError(401, 'Sign in to continue.');
}

const cookie = (maxAge: number) =>
  ({ httpOnly: true, sameSite: 'strict', secure: inProduction(), path: '/', maxAge }) as const;

export function startSession(response: NextResponse) {
  const expires = String(Math.floor(Date.now() / 1000) + LIFETIME_SECONDS);
  response.cookies.set(COOKIE, `${expires}.${sign(expires)}`, cookie(LIFETIME_SECONDS));
  return response;
}

export function endSession(response: NextResponse) {
  response.cookies.set(COOKIE, '', cookie(0));
  return response;
}
