import { after, NextResponse } from 'next/server';
import { refreshProfiles } from '@/server/coding-profiles';
import { config } from '@/server/config';
import { now } from '@/server/db';
import { queryParams, route } from '@/server/http';
import { HttpError } from '@/server/http-error';
import { enqueueStudents, hasReadyJobs, runWorker, WORK_MS } from '@/server/queue';
import { sameSecret } from '@/server/session';

export const maxDuration = 300;

/** Enough for a few hundred students. Whatever is left waits for the next scheduled run. */
const MAX_RUNS = 8;

const authorized = (header: string | null) =>
  config.cronSecret !== '' && sameSecret(header ?? '', `Bearer ${config.cronSecret}`);

/** Scheduled by vercel.json, with its own secret instead of a sign-in. Syncs every student who is due, across several runs if one is not enough. */
export const GET = route(async request => {
  const startedAt = Date.now();
  if (!authorized(request.headers.get('authorization'))) throw new HttpError(401, 'Unauthorized');
  const run = queryParams(request).int('run', 1, MAX_RUNS, 1);
  const queued = run === 1 ? await enqueueStudents({ cutoff: now(-config.syncIntervalMinutes * 60_000) }) : 0;

  after(async () => {
    try {
      const [{ processed, accepted }] = await Promise.all([
        runWorker(startedAt + WORK_MS), refreshProfiles(startedAt + WORK_MS),
      ]);
      console.info(`Scheduled sync, run ${run}: queued ${queued}, processed ${processed}.`);
      if (!accepted || !processed || run === MAX_RUNS || !await hasReadyJobs()) return;
      const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
      const next = new URL(`/api/cron/sync?run=${run + 1}`, domain ? `https://${domain}` : request.nextUrl.origin);
      const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      const response = await fetch(next, {
        headers: {
          authorization: `Bearer ${config.cronSecret}`,
          // Lets the request through when Deployment Protection covers the whole site.
          ...(bypass && { 'x-vercel-protection-bypass': bypass }),
        },
        cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(20_000),
      });
      if (response.status !== 202) console.warn(`Could not continue the scheduled sync: HTTP ${response.status}.`);
    } catch (error) {
      console.error('Scheduled sync stopped:', error);
    }
  });
  return NextResponse.json({ queued, run, status: 'STARTED' }, { status: 202 });
}, 'everyone');
