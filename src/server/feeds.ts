import { db, now } from './db';

/** After an error a site is asked again only after this long. */
const RETRY_MS = 10 * 60_000;

/** Reads a list from another site when it is due and stores it. A failure keeps what is stored. */
export async function refreshFeed(key: string, site: string, keepMs: number, read: () => Promise<unknown>) {
  // Only the first of several simultaneous requests gets a row back.
  const [turn] = await db.query(
    `INSERT INTO feeds AS f (name, next_check_at) VALUES ($1, $2)
     ON CONFLICT (name) DO UPDATE SET next_check_at = excluded.next_check_at WHERE f.next_check_at <= $3 RETURNING name`,
    [key, now(RETRY_MS), now()]);
  if (!turn) return;
  try {
    const content = await read();
    await db.query('UPDATE feeds SET content = $2, next_check_at = $3 WHERE name = $1', [key, JSON.stringify(content), now(keepMs)]);
  } catch (error) {
    console.warn(`Could not read ${key} from ${site}:`, (error as Error).message);
  }
}
