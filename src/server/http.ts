import { NextResponse, type NextRequest } from 'next/server';
import type { z } from 'zod';
import { requireEditor } from './access';
import { HttpError } from './http-error';

const MAX_ID = 2_147_483_647;

/**
 * Wraps a route handler. Returned values become JSON, and errors become `{ detail }`. Everyone may read. Any method
 * other than GET counts as a change and is refused to visitors, unless the route says it only reads.
 */
export function route(
  handler: (request: NextRequest, params: Record<string, string>) => Promise<unknown>,
  { readsOnly = false } = {},
) {
  return async (request: NextRequest, context: { params: Promise<Record<string, string>> }) => {
    try {
      if (!readsOnly && !['GET', 'HEAD'].includes(request.method)) requireEditor(request);
      const result = await handler(request, await context.params);
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        return NextResponse.json({ detail: error.message }, { status: error.status });
      }
      console.error(`${request.method} ${request.nextUrl.pathname} failed:`, error);
      return NextResponse.json({ detail: 'Something went wrong. Please try again.' }, { status: 500 });
    }
  };
}

function integer(name: string, raw: string, min: number, max: number) {
  const value = /^\s*[+-]?\d+\s*$/.test(raw) ? Number(raw) : NaN;
  if (!(value >= min && value <= max)) {
    throw new HttpError(422, `${name} must be a whole number between ${min} and ${max}.`);
  }
  return value;
}

export function pathId(params: Record<string, string>) {
  return integer('id', params.id, -MAX_ID, MAX_ID);
}

export function queryParams(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  return {
    text: (name: string) => search.get(name) ?? undefined,
    id: (name: string) => {
      const raw = search.get(name);
      return raw === null ? undefined : integer(name, raw, -MAX_ID, MAX_ID);
    },
    int: <T extends number | undefined>(name: string, min: number, max: number, fallback: T) => {
      const raw = search.get(name);
      return raw === null ? fallback : integer(name, raw, min, max);
    },
    flag: <T extends boolean | undefined>(name: string, fallback: T) => {
      const raw = search.get(name)?.toLowerCase();
      if (raw === undefined) return fallback;
      if (['true', '1', 'yes', 'on'].includes(raw)) return true;
      if (['false', '0', 'no', 'off'].includes(raw)) return false;
      throw new HttpError(422, `${name} must be true or false.`);
    },
    range: () => ({
      dateRange: search.get('date_range') ?? undefined,
      dateFrom: search.get('date_from') ?? undefined,
      dateTo: search.get('date_to') ?? undefined,
      timezone: search.get('tz') ?? undefined,
    }),
  };
}

export async function readBody<T extends z.ZodType>(request: NextRequest, schema: T): Promise<z.infer<T>> {
  const result = schema.safeParse(await request.json().catch(() => undefined));
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  const field = issue.path.join('.');
  throw new HttpError(422, field ? `${field}: ${issue.message}` : 'The request body is not valid.');
}
