import { z } from 'zod';
import { mayEdit } from '@/server/access';
import { Entry, listClass, saveClass } from '@/server/class';
import { refreshIfStale } from '@/server/coding-profiles';
import { readBody, route } from '@/server/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Answers with the stored results at once and brings outdated ones up to date afterwards. */
export const GET = route(async request => {
  const startedAt = Date.now();
  const list = await listClass();
  await refreshIfStale(startedAt);
  // University IDs are only needed for editing.
  return mayEdit(request) ? list : { ...list, students: list.students.map(({ uid, ...student }) => student) };
});

const Entries = z.object({ students: z.array(Entry).min(1).max(1000) });

export const POST = route(async request => {
  const startedAt = Date.now();
  const saved = await saveClass((await readBody(request, Entries)).students);
  await refreshIfStale(startedAt);
  return { saved };
});
