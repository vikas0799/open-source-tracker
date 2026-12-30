import { refreshIfStale } from '@/server/coding-profiles';
import { config } from '@/server/config';
import { now } from '@/server/db';
import { queryParams, readBody, route } from '@/server/http';
import { applyLists, Lists, sendLists } from '@/server/publish';
import { enqueueStudents, startWorker } from '@/server/queue';

export const maxDuration = 300;

/** On the teacher's computer: sends the lists to the live site. */
export const POST = route(request => sendLists(queryParams(request).flag('preview', false)));

/** On the live site: takes the lists over, then reads what is new for the students on them. */
export const PUT = route(async request => {
  const startedAt = Date.now();
  const preview = queryParams(request).flag('preview', false);
  const changes = await applyLists(await readBody(request, Lists), preview);
  if (!preview) {
    await enqueueStudents({ cutoff: now(-config.syncIntervalMinutes * 60_000) });
    startWorker(startedAt);
    await refreshIfStale(startedAt);
  }
  return changes;
});
