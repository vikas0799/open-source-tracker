import { z } from 'zod';
import type { Changes, Published } from '@/types/publish';
import { MIN_KEY_LENGTH } from './access';
import { Entry, saveClass } from './class';
import { config } from './config';
import { db, now, type Db } from './db';
import { HttpError } from './http-error';

const Student = z.object({
  github_username: z.string().trim().min(1).max(100),
  github_user_id: z.int().nullable(),
  display_name: z.string().max(150).nullable(),
  is_active: z.boolean(),
});

/** What the teacher edits. Pull requests and coding results are left out, because each site reads those itself. */
export const Lists = z.object({ class: z.array(Entry).max(2000), students: z.array(Student).max(2000) });
type Lists = z.infer<typeof Lists>;

const DETAILS = ['name', 'campus', 'github', 'codeforces', 'leetcode', 'portfolio'] as const;

async function applyClass(tx: Db, entries: Lists['class'], preview: boolean): Promise<Changes> {
  const key = ({ batch, uid }: { batch: number; uid: string }) => `${batch}/${uid}`;
  const rows = await tx.query<Lists['class'][number] & { id: number }>(
    `SELECT id, batch, uid, ${DETAILS.join(', ')} FROM class_members ORDER BY name, id`);
  const current = new Map(rows.map(row => [key(row), row]));
  const listed = new Set(entries.map(key));
  const added = entries.filter(entry => !current.has(key(entry)));
  const changed = entries.filter(entry => {
    const row = current.get(key(entry));
    return row && DETAILS.some(detail => row[detail] !== entry[detail]);
  });
  const removed = rows.filter(row => !listed.has(key(row)));
  if (!preview) {
    await saveClass([...added, ...changed], tx);
    await tx.query('DELETE FROM class_members WHERE id = ANY($1::int[])', [removed.map(row => row.id)]);
  }
  return { added: added.length, changed: changed.length, removed: removed.map(row => row.name) };
}

async function applyStudents(tx: Db, entries: Lists['students'], preview: boolean): Promise<Changes> {
  type Known = Lists['students'][number] & { id: number };
  const rows = await tx.query<Known>(
    'SELECT id, github_username, github_user_id, display_name, is_active FROM students ORDER BY id FOR UPDATE');
  // An account keeps its number when it is renamed. Students from the class file have no number yet.
  const find = (entry: Lists['students'][number]) =>
    rows.find(row => row.github_user_id !== null && row.github_user_id === entry.github_user_id)
    ?? rows.find(row => row.github_username.toLowerCase() === entry.github_username.toLowerCase()
      && (row.github_user_id === null || entry.github_user_id === null));
  const matches = entries.map(entry => ({ entry, row: find(entry) }));
  const added = matches.filter(({ row }) => !row);
  const changed = matches.filter(({ entry, row }) =>
    row && (entry.is_active !== row.is_active || (entry.display_name !== null && entry.display_name !== row.display_name)));
  const listed = new Set(matches.map(({ row }) => row?.id));
  const removed = rows.filter(row => !listed.has(row.id));
  if (!preview) {
    await tx.query('DELETE FROM students WHERE id = ANY($1::int[])', [removed.map(row => row.id)]);
    for (const { entry, row } of changed) {
      await tx.query('UPDATE students SET display_name = coalesce($2, display_name), is_active = $3, updated_at = $4 WHERE id = $1',
        [row!.id, entry.display_name, entry.is_active, now()]);
    }
    for (const { entry } of added) {
      await tx.query(
        `INSERT INTO students (github_username, github_user_id, display_name, profile_url, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6)`,
        [entry.github_username, entry.github_user_id, entry.display_name, `https://github.com/${entry.github_username}`, entry.is_active, now()]);
    }
  }
  return { added: added.length, changed: changed.length, removed: removed.map(row => row.display_name || row.github_username) };
}

const UNCHANGED: Changes = { added: 0, changed: 0, removed: [] };

/** Makes both lists equal to the given ones. An empty list changes nothing, so a fresh copy of the app cannot wipe the site. */
export const applyLists = (lists: Lists, preview: boolean): Promise<Published> => db.transaction(async tx => ({
  class: lists.class.length ? await applyClass(tx, lists.class, preview) : UNCHANGED,
  students: lists.students.length ? await applyStudents(tx, lists.students, preview) : UNCHANGED,
}));

/** Sends the lists in this database to the live site, or only asks what would change there. */
export async function sendLists(preview: boolean): Promise<Published> {
  const { liveUrl, publishKey } = config;
  if (!/^https:\/\//.test(liveUrl) || publishKey.length < MIN_KEY_LENGTH) {
    throw new HttpError(503, `Set LIVE_URL and PUBLISH_KEY (at least ${MIN_KEY_LENGTH} characters) in .env.local. The README explains how.`);
  }
  const [members, students] = await Promise.all([
    db.query(`SELECT batch, uid, ${DETAILS.join(', ')} FROM class_members ORDER BY batch, uid`),
    db.query('SELECT github_username, github_user_id, display_name, is_active FROM students ORDER BY created_at, id'),
  ]);
  const response = await fetch(new URL(`/api/publish?preview=${preview}`, liveUrl), {
    method: 'PUT',
    headers: { authorization: `Bearer ${publishKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ class: members, students }),
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(60_000),
  }).catch(() => { throw new HttpError(502, 'The live site did not answer. Check your connection and try again.'); });
  if (response.status === 403) {
    throw new HttpError(502, 'The live site refused the lists. PUBLISH_KEY must be the same in .env.local and on Vercel.');
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw new HttpError(502, `The live site answered: ${answer?.detail ?? `HTTP ${response.status}`}`);
  return answer;
}
