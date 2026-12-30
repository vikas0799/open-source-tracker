import { db } from '@/server/db';
import { pathId, route } from '@/server/http';
import { HttpError } from '@/server/http-error';

export const DELETE = route(async (_request, params) => {
  const [removed] = await db.query('DELETE FROM class_members WHERE id = $1 RETURNING name', [pathId(params)]);
  if (!removed) throw new HttpError(404, 'Student not found.');
  return { message: `${removed.name} was removed from the class list.` };
});
