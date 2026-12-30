import { db } from '@/server/db';
import { pathId, queryParams, route } from '@/server/http';
import { HttpError } from '@/server/http-error';
import { enqueueOne, startWorker } from '@/server/queue';

export const maxDuration = 300;

export const POST = route(async (request, params) => {
  const startedAt = Date.now();
  const id = pathId(params);
  const full = queryParams(request).flag('force_full', false);
  const result = await db.transaction(async tx => {
    const [student] = await tx.query('SELECT github_username, last_synced_at FROM students WHERE id = $1 FOR UPDATE', [id]);
    if (!student) throw new HttpError(404, 'Student not found.');
    return {
      message: `Synchronization queued for '${student.github_username}'.`,
      job_id: await enqueueOne(tx, id, full || !student.last_synced_at),
      student_id: id,
      status: 'QUEUED',
    };
  });
  startWorker(startedAt);
  return result;
});
