import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { config } from './config';
import { HttpError } from './http-error';

export const MIN_KEY_LENGTH = 32;
const THIS_COMPUTER = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** Whether the request carries the secret. Compares without revealing, through its timing, how much was right. */
export function carries(request: NextRequest, secret: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const received = request.headers.get('authorization') ?? '';
  return secret !== '' && timingSafeEqual(digest(received), digest(`Bearer ${secret}`));
}

/** Another website open in the same browser can reach this address too, but its requests name that site as their origin. */
function fromThisComputer(request: NextRequest) {
  const host = request.headers.get('host') ?? '';
  const origin = request.headers.get('origin');
  return THIS_COMPUTER.test(host) && (!origin || (URL.canParse(origin) && new URL(origin).host === host));
}

/**
 * Everyone may read, and nobody signs in. Changes are made on the teacher's computer, where `npm run dev` answers only
 * local requests. The deployed site accepts them only with PUBLISH_KEY, which the local copy sends when it publishes.
 */
export function mayEdit(request: NextRequest) {
  if (process.env.NODE_ENV !== 'production') return fromThisComputer(request);
  return config.publishKey.length >= MIN_KEY_LENGTH && carries(request, config.publishKey);
}

export function requireEditor(request: NextRequest) {
  if (!mayEdit(request)) throw new HttpError(403, 'This site is read-only. Changes are made on the teacher’s computer.');
}
