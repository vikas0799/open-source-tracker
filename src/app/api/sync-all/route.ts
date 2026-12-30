import { queryParams, route } from '@/server/http';
import { enqueueStudents, startWorker } from '@/server/queue';

export const maxDuration = 300;

export const POST = route(async request => {
  const startedAt = Date.now();
  const queued = await enqueueStudents({ full: queryParams(request).flag('force_full', false), priority: 5 });
  startWorker(startedAt);
  return { message: `Queued ${queued} active student(s) for batch synchronization.`, queued_count: queued, status: 'QUEUED' };
});
