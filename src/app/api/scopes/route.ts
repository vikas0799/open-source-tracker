import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db, now } from '@/server/db';
import { readBody, route } from '@/server/http';
import { HttpError } from '@/server/http-error';

export const dynamic = 'force-dynamic';

export const GET = route(() => db.query('SELECT * FROM tracking_scopes ORDER BY created_at, id'));

const NewScope = z.object({
  scope_type: z.string(),
  scope_value: z.string().trim().min(1).max(255),
  display_name: z.string().max(255).nullish(),
  url: z.string().max(255).nullish(),
});

export const POST = route(async request => {
  const body = await readBody(request, NewScope);
  const type = body.scope_type.toLowerCase().trim();
  const value = body.scope_value;
  if (!['global', 'organization', 'repository'].includes(type)) {
    throw new HttpError(400, "scope_type must be 'global', 'organization', or 'repository'.");
  }
  if (type === 'repository' && !value.includes('/')) {
    throw new HttpError(400, "Repository scope_value must be in the format 'owner/repo'.");
  }
  const [existing] = await db.query('SELECT 1 FROM tracking_scopes WHERE lower(scope_value) = lower($1)', [value]);
  if (existing) throw new HttpError(400, `Scope '${value}' already configured.`);
  const url = body.url || (type === 'global' ? null : `https://github.com/${value}`);
  const [scope] = await db.query(
    `INSERT INTO tracking_scopes (scope_type, scope_value, display_name, url, is_active, created_at)
     VALUES ($1, $2, $3, $4, TRUE, $5) RETURNING *`, [type, value, body.display_name || value, url, now()]);
  return NextResponse.json(scope, { status: 201 });
});
