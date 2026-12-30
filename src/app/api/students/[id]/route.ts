import { z } from 'zod';
import { db, now } from '@/server/db';
import { pathId, queryParams, readBody, route } from '@/server/http';
import { HttpError } from '@/server/http-error';
import { findStudent, withMetrics } from '@/server/students';

export const GET = route(async (_request, params) => (await withMetrics([await findStudent(pathId(params))]))[0]);

const Changes = z.object({
  display_name: z.string().max(150).nullish(),
  is_active: z.boolean().nullish(),
});

export const PATCH = route(async (request, params) => {
  const id = pathId(params);
  const { display_name: displayName, is_active: active } = await readBody(request, Changes);
  const students = await db.query(
    `UPDATE students SET display_name = coalesce($2, display_name), is_active = coalesce($3, is_active), updated_at = $4
     WHERE id = $1 RETURNING *`, [id, displayName ?? null, active ?? null, now()]);
  if (!students.length) throw new HttpError(404, 'Student not found.');
  return (await withMetrics(students))[0];
});

export const DELETE = route(async (request, params) => {
  const { id, github_username: username } = await findStudent(pathId(params));
  if (queryParams(request).flag('hard_delete', true)) {
    await db.query('DELETE FROM students WHERE id = $1', [id]);
    return { message: `Student '${username}' permanently deleted.` };
  }
  await db.query('UPDATE students SET is_active = FALSE, updated_at = $2 WHERE id = $1', [id, now()]);
  return { message: `Student '${username}' archived successfully.` };
});
