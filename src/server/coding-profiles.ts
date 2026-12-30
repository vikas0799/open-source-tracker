import { after } from 'next/server';
import { db, now } from './db';
import { refreshFeed } from './feeds';
import { sleep } from './github';
import { WORK_MS } from './queue';

const MINUTE = 60_000;
/** Results older than this are read again when someone opens a leaderboard. */
const FRESH_MS = 10 * MINUTE;
const RECHECK_MISSING_MS = 24 * 60 * MINUTE;
/** After an error the site gets a break, however often the page asks. */
const BREAK_MS = 2 * MINUTE;
/** Codeforces allows one request every two seconds. */
const CODEFORCES_INTERVAL_MS = 2_100;
const TIMEOUT_MS = 20_000;
/** The number of questions on a site grows by a few each week. */
const RECOUNT_MS = 24 * 60 * MINUTE;

type Site = 'codeforces' | 'leetcode';

const stale = (site: Site) => `${site} IS NOT NULL AND (${site}_checked_at IS NULL
  OR ${site}_checked_at < CASE WHEN ${site}_found THEN $1::timestamp ELSE $2::timestamp END)`;
const limits = () => [now(-FRESH_MS), now(-RECHECK_MISSING_MS)];

const staleNames = async (site: Site, count: number) => (await db.query(
  `SELECT lower(${site}) AS name FROM class_members WHERE ${stale(site)}
   GROUP BY 1 ORDER BY min(${site}_checked_at) NULLS FIRST, 1 LIMIT ${count}`, limits())).map(row => row.name as string);

async function requestJson(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${response.status} without JSON`);
  }
}

/** LeetCode has no documented API. This is the one its own pages use. */
const askLeetCode = (query: string, variables = {}) => requestJson('https://leetcode.com/graphql', {
  method: 'POST',
  headers: { 'content-type': 'application/json', referer: 'https://leetcode.com' },
  body: JSON.stringify({ query, variables }),
});

async function countLeetCode() {
  const { data } = await askLeetCode('{ allQuestionsCount { difficulty count } }');
  const count = (level: string) => {
    const found = data?.allQuestionsCount?.find((entry: { difficulty: string }) => entry.difficulty === level)?.count;
    if (!found) throw new Error(`no count for ${level}`);
    return found;
  };
  return { easy: count('Easy'), medium: count('Medium'), hard: count('Hard') };
}

async function refreshLeetCode(deadline: number) {
  await refreshFeed('leetcode-questions', 'LeetCode', RECOUNT_MS, countLeetCode);
  for (;;) {
    const names = await staleNames('leetcode', 40);
    if (!names.length || Date.now() + TIMEOUT_MS > deadline) return;
    const { data } = await askLeetCode(
      `query(${names.map((_, i) => `$n${i}: String!`).join(', ')}) {${names.map((_, i) => `
        u${i}: matchedUser(username: $n${i}) { submitStatsGlobal { acSubmissionNum { difficulty count } } profile { ranking } }
        c${i}: userContestRanking(username: $n${i}) { rating }`).join('')} }`,
      Object.fromEntries(names.map((name, i) => [`n${i}`, name])));
    if (!data) throw new Error('LeetCode refused the query');
    const rows = names.map((name, i) => {
      const user = data[`u${i}`];
      const solved = (level: string) => user?.submitStatsGlobal?.acSubmissionNum
        ?.find((entry: { difficulty: string }) => entry.difficulty === level)?.count ?? null;
      const rating = data[`c${i}`]?.rating;
      return {
        name, found: Boolean(user), easy: solved('Easy'), medium: solved('Medium'), hard: solved('Hard'),
        rating: rating ? Math.round(rating) : null, rank: user?.profile?.ranking ?? null,
      };
    });
    await db.query(
      `UPDATE class_members m SET leetcode_found = r.found, leetcode_easy = r.easy, leetcode_medium = r.medium,
         leetcode_hard = r.hard, leetcode_rating = r.rating, leetcode_rank = r.rank, leetcode_checked_at = $2
       FROM jsonb_to_recordset($1::jsonb) AS r(name text, found boolean, easy int, medium int, hard int, rating int, rank int)
       WHERE lower(m.leetcode) = r.name`, [JSON.stringify(rows), now()]);
    await sleep(500);
  }
}

interface CodeforcesUser { rating?: number; maxRating?: number; rank?: string; lastOnlineTimeSeconds: number }
interface Submission { verdict?: string; problem: { contestId?: number; problemsetName?: string; index: string; name: string } }

async function refreshCodeforces(deadline: number) {
  let last = 0;
  const ask = async (path: string) => {
    await sleep(Math.max(0, last + CODEFORCES_INTERVAL_MS - Date.now()));
    last = Date.now();
    return requestJson(`https://codeforces.com/api/${path}`);
  };
  const outOfTime = () => Date.now() + TIMEOUT_MS + CODEFORCES_INTERVAL_MS > deadline;
  await refreshFeed('codeforces-questions', 'Codeforces', RECOUNT_MS, async () => {
    const total = (await ask('problemset.problems')).result?.problems?.length;
    if (!total) throw new Error('no problems');
    return { total };
  });

  for (;;) {
    let names = await staleNames('codeforces', 100);
    if (!names.length) break;
    while (names.length) {
      if (outOfTime()) return;
      const { status, result, comment } = await ask(`user.info?handles=${names.map(encodeURIComponent).join(';')}`);
      if (status === 'OK') {
        const rows = (result as CodeforcesUser[]).map((user, i) => ({
          name: names[i], rating: user.rating ?? null, max_rating: user.maxRating ?? null, title: user.rank ?? null,
          seen_at: new Date(user.lastOnlineTimeSeconds * 1000).toISOString(),
        }));
        // Counting solved problems takes a request per student, so it is repeated only after a new visit.
        await db.query(
          `UPDATE class_members m SET codeforces_found = TRUE, codeforces_rating = r.rating, codeforces_max_rating = r.max_rating,
             codeforces_title = r.title, codeforces_seen_at = r.seen_at, codeforces_checked_at = $2,
             codeforces_recount = coalesce(m.codeforces_recount, TRUE) OR m.codeforces_seen_at IS DISTINCT FROM r.seen_at
           FROM jsonb_to_recordset($1::jsonb) AS r(name text, rating int, max_rating int, title text, seen_at timestamp)
           WHERE lower(m.codeforces) = r.name`, [JSON.stringify(rows), now()]);
        break;
      }
      // One unknown name fails the whole request.
      const missing = /User with handle (\S+) not found/i.exec(comment ?? '')?.[1].toLowerCase();
      if (!missing || !names.includes(missing)) throw new Error(`Codeforces: ${comment ?? status}`);
      names = names.filter(name => name !== missing);
      await db.query(
        `UPDATE class_members SET codeforces_found = FALSE, codeforces_rating = NULL, codeforces_max_rating = NULL,
           codeforces_title = NULL, codeforces_solved = NULL, codeforces_checked_at = $2 WHERE lower(codeforces) = $1`,
        [missing, now()]);
    }
  }

  for (;;) {
    const [next] = await db.query(
      `SELECT lower(codeforces) AS name FROM class_members WHERE codeforces_found AND codeforces_recount
       ORDER BY codeforces_solved NULLS FIRST, id LIMIT 1`);
    if (!next || outOfTime()) return;
    const { status, result, comment } = await ask(`user.status?handle=${encodeURIComponent(next.name)}`);
    if (status !== 'OK') throw new Error(`Codeforces: ${comment ?? status}`);
    const solved = new Set((result as Submission[]).filter(submission => submission.verdict === 'OK')
      .map(({ problem }) => `${problem.contestId ?? problem.problemsetName} ${problem.index} ${problem.name}`));
    await db.query('UPDATE class_members SET codeforces_solved = $2, codeforces_recount = FALSE WHERE lower(codeforces) = $1',
      [next.name, solved.size]);
  }
}

/** Runs the work unless another instance is already doing it. */
async function exclusively(name: Site, deadline: number, work: (deadline: number) => Promise<void>) {
  const [lease] = await db.query(
    `INSERT INTO leases AS l (name, held_until) VALUES ($1, $2)
     ON CONFLICT (name) DO UPDATE SET held_until = excluded.held_until WHERE l.held_until <= $3 RETURNING name`,
    [name, new Date(deadline + MINUTE / 2).toISOString(), now()]);
  if (!lease) return;
  let pause = 0;
  try {
    await work(deadline);
  } catch (error) {
    console.warn(`Could not read ${name} profiles:`, (error as Error).message);
    pause = BREAK_MS;
  }
  await db.query('UPDATE leases SET held_until = $2 WHERE name = $1', [name, now(pause)]);
}

/** Reads what is new or outdated from both sites. Whatever does not fit into this run waits for the next one. */
export const refreshProfiles = (deadline: number) => Promise.all([
  exclusively('leetcode', deadline, refreshLeetCode), exclusively('codeforces', deadline, refreshCodeforces),
]);

/** Starts a refresh after the response if any result or question count is outdated. */
export async function refreshIfStale(startedAt: number) {
  const [row] = await db.query(
    `SELECT EXISTS (SELECT 1 FROM class_members
       WHERE ${stale('codeforces')} OR ${stale('leetcode')} OR codeforces_found AND codeforces_recount
         OR (SELECT count(*) FROM feeds WHERE name IN ('leetcode-questions', 'codeforces-questions') AND next_check_at > $3) < 2) AS stale`,
    [...limits(), now()]);
  if (!row.stale) return;
  after(async () => {
    try {
      await refreshProfiles(startedAt + WORK_MS);
    } catch (error) {
      console.error('Profile refresh stopped:', error);
    }
  });
}
