import { z } from 'zod';
import { db } from '@/server/db';
import { pathId, readBody, route } from '@/server/http';
import { HttpError } from '@/server/http-error';

const Changes = z.object({
  is_active: z.boolean().nullish(),
  display_name: z.string().max(255).nullish(),
});

export const PATCH = route(async (request, params) => {
  const id = pathId(params);
  const { is_active: active, display_name: displayName } = await readBody(request, Changes);
  const [scope] = await db.query(
    `UPDATE tracking_scopes SET is_active = coalesce($2, is_active), display_name = coalesce($3, display_name)
     WHERE id = $1 RETURNING *`, [id, active ?? null, displayName ?? null]);
  if (!scope) throw new HttpError(404, 'Scope not found.');
  return scope;
});

export const DELETE = route(async (_request, params) => {
  const [scope] = await db.query('SELECT * FROM tracking_scopes WHERE id = $1', [pathId(params)]);
  if (!scope) throw new HttpError(404, 'Scope not found.');
  if (scope.scope_type === 'global') {
    throw new HttpError(400, 'The global public scope cannot be deleted. You may disable it instead.');
  }
  await db.query('DELETE FROM tracking_scopes WHERE id = $1', [scope.id]);
  return { message: `Scope '${scope.scope_value}' deleted successfully.` };
});
