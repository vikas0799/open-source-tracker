import { db, now } from '@/server/db';
import { GitHubAuthError } from '@/server/github';
import { pathId, route } from '@/server/http';
import { HttpError } from '@/server/http-error';
import { startWorker } from '@/server/queue';

export const maxDuration = 300;

export const GET = route(async (_request, params) => {
  const startedAt = Date.now();
  const [job] = await db.query('SELECT * FROM sync_jobs WHERE id = $1', [pathId(params)]);
  if (!job) throw new HttpError(404, 'Sync job not found.');
  // The page polls while a teacher waits. Pick up work whose first function was busy or stopped early.
  const ready = job.status === 'pending' ? job.available_at : job.status === 'running' ? job.locked_until : null;
  if (ready && Date.parse(ready) <= Date.parse(now())) startWorker(startedAt);
  return {
    id: job.id, student_id: job.student_id, status: job.status,
    // Never expose arbitrary errors or GitHub responses to the browser.
    ...(job.status === 'failed' && job.last_error === GitHubAuthError.code && { detail: GitHubAuthError.detail }),
  };
});
