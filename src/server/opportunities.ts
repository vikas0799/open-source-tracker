import { after } from 'next/server';
import { z } from 'zod';
import type { Contest, Hackathon, Job, Opportunities } from '@/types/opportunities';
import { db, now } from './db';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TIMEOUT_MS = 12_000;
/** After an error a site is asked again only after this long. */
const RETRY_MS = 10 * 60_000;

const TECH = /\b(engineer(ing)?|developer|software|programmer|front[- ]?end|back[- ]?end|full[- ]?stack|devops|sre|data|machine learning|ml|ai|genai|mobile|android|ios|qa|testing|tester|web|cloud|security|cyber\w*|python|java(script)?|typescript|react|node(\.js)?|golang|rust|flutter|robotics|ui|ux|technical|technology|it)\b/i;
const OTHER_FIELD = /\b(mechanical|manufacturing|civil|electrical|chemical|sales|marketing|recruit\w*|account(s|ing|ant)?|finance|legal|teacher|tutor|writers?|copywriter|content)\b/i;
const FRESHER = /\b(junior|jr\.?|graduate|new grad|entry[- ]level|trainee|apprentice|fresher)\b/i;
const INTERN = /\bintern(ship)?\b/i;
const isTech = (title: string) => TECH.test(title) && !OTHER_FIELD.test(title);

const isWebAddress = (url: string) => URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);
const link = z.string().refine(isWebAddress);
/** Drops entries that lack what the page needs instead of rejecting the whole list. */
const list = <T extends z.ZodType>(entry: T) =>
  z.array(z.unknown()).transform(items => items.flatMap(item => entry.safeParse(item).data ?? []) as z.infer<T>[]);

async function requestJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Reads the last day from "Nov 11, 2026 - Jan 11, 2027", "Jan 09 - 11, 2027" or "Jan 09, 2027". */
export function lastDay(dates: string) {
  const year = /(\d{4})\s*$/.exec(dates)?.[1];
  const [start, end = start] = dates.split(/\s+-\s+/);
  const day = /(?:^|\s)(\d{1,2})(?:,|$)/.exec(end)?.[1];
  const month = MONTHS.indexOf((/[a-z]{3}/i.exec(end) ?? /[a-z]{3}/i.exec(start))?.[0].toLowerCase() ?? '');
  return year && day && month >= 0 ? `${year}-${String(month + 1).padStart(2, '0')}-${day.padStart(2, '0')}` : null;
}

const Listings = z.object({
  jobs: list(z.object({
    id: z.string(), title: z.string(), company: z.string(), url: link, location: z.string(),
    openToIndia: z.string(), fresher: z.boolean(), postedAt: z.string().nullable(), source: z.string(),
  })),
  hackathons: list(z.object({
    id: z.string(), title: z.string(), organizer: z.string(), url: link, location: z.string(), dates: z.string(),
    state: z.string(), prize: z.string(), themes: z.array(z.string()),
  })),
});

/** Bitwise School already collects remote jobs and Devpost hackathons, and refreshes them every three days. */
async function bitwise(): Promise<Partial<Opportunities>> {
  const { jobs, hackathons } = Listings.parse(await requestJson('https://www.bitwiseschool.com/data/opportunities.json'));
  return {
    jobs: jobs.filter(job => job.openToIndia === 'yes' && isTech(job.title)).map(({ id, title, company, url, location, fresher, postedAt, source }) => ({
      id, title, company, url, location, posted_at: postedAt, source,
      kind: INTERN.test(title) ? 'internship' : fresher ? 'fresher' : 'job',
    })),
    hackathons: hackathons.map(({ state, ...hackathon }) => ({
      ...hackathon, open: state === 'open', prize: /[1-9]/.test(hackathon.prize) ? hackathon.prize : '', ends_on: lastDay(hackathon.dates),
    })),
  };
}

const HimalayasJobs = z.object({
  jobs: list(z.object({
    guid: z.string(), title: z.string(), companyName: z.string(), applicationLink: link, pubDate: z.number(),
    expiryDate: z.number().nullish(), employmentType: z.string().nullish(), locationRestrictions: z.array(z.string()).nullish(),
  })),
});

/** Its terms ask for a visible credit and for its own application links. */
async function himalayas(): Promise<Partial<Opportunities>> {
  const search = async (params: string) => HimalayasJobs.parse(
    await requestJson(`https://himalayas.app/jobs/api/search?country=IN&ai_training=hide&sort=recent&${params}`)).jobs;
  const found = (await Promise.all([
    ...[1, 2, 3, 4, 5].map(page => search(`employment_type=Intern&page=${page}`)),
    search('seniority=Entry-level&q=developer'), search('seniority=Entry-level&q=software'),
  ])).flat();
  return {
    jobs: found.filter(job => isTech(job.title) && !(job.expiryDate && job.expiryDate * 1000 < Date.now())).map(job => {
      const places = job.locationRestrictions ?? [];
      return {
        id: `himalayas-${job.guid}`, title: job.title, company: job.companyName, url: job.applicationLink,
        location: !places.length ? 'Remote, worldwide' : places.length === 1 ? `Remote, ${places[0]}` : 'Remote, India and others',
        kind: job.employmentType === 'Intern' || INTERN.test(job.title) ? 'internship' : 'fresher',
        posted_at: new Date(job.pubDate * 1000).toISOString(), source: 'Himalayas',
      };
    }),
  };
}

const CodeforcesContests = z.object({
  result: list(z.object({ id: z.number(), name: z.string(), phase: z.string(), startTimeSeconds: z.number(), durationSeconds: z.number() })),
});

async function codeforces(): Promise<Partial<Opportunities>> {
  const { result } = CodeforcesContests.parse(await requestJson('https://codeforces.com/api/contest.list?gym=false'));
  return {
    contests: result.filter(contest => contest.phase === 'BEFORE').map(contest => ({
      id: `codeforces-${contest.id}`, title: contest.name, url: `https://codeforces.com/contests/${contest.id}`,
      starts_at: new Date(contest.startTimeSeconds * 1000).toISOString(), minutes: contest.durationSeconds / 60, platform: 'Codeforces',
    })),
  };
}

const LeetCodeContests = z.object({
  data: z.object({
    upcomingContests: list(z.object({ title: z.string(), titleSlug: z.string(), startTime: z.number(), duration: z.number() })),
  }),
});

async function leetcode(): Promise<Partial<Opportunities>> {
  const { data } = LeetCodeContests.parse(await requestJson('https://leetcode.com/graphql', {
    method: 'POST', headers: { 'content-type': 'application/json', referer: 'https://leetcode.com' },
    body: JSON.stringify({ query: '{ upcomingContests { title titleSlug startTime duration } }' }),
  }));
  return {
    contests: data.upcomingContests.map(contest => ({
      id: `leetcode-${contest.titleSlug}`, title: contest.title, url: `https://leetcode.com/contest/${contest.titleSlug}/`,
      starts_at: new Date(contest.startTime * 1000).toISOString(), minutes: contest.duration / 60, platform: 'LeetCode',
    })),
  };
}

const SOURCES: Record<string, { name: string; keep: number; read: () => Promise<Partial<Opportunities>> }> = {
  himalayas: { name: 'Himalayas', keep: 6 * HOUR, read: himalayas },
  bitwise: { name: 'Bitwise School', keep: 3 * HOUR, read: bitwise },
  codeforces: { name: 'Codeforces', keep: HOUR, read: codeforces },
  leetcode: { name: 'LeetCode', keep: HOUR, read: leetcode },
};

/** Reads one site and stores its entries. A failure keeps the stored ones. */
async function refresh(key: string) {
  const { name, keep, read } = SOURCES[key];
  // Only the first of several simultaneous requests gets a row back.
  const [turn] = await db.query(
    `INSERT INTO feeds AS f (name, next_check_at) VALUES ($1, $2)
     ON CONFLICT (name) DO UPDATE SET next_check_at = excluded.next_check_at WHERE f.next_check_at <= $3 RETURNING name`,
    [key, now(RETRY_MS), now()]);
  if (!turn) return;
  try {
    const content = await read();
    await db.query('UPDATE feeds SET content = $2, next_check_at = $3 WHERE name = $1', [key, JSON.stringify(content), now(keep)]);
  } catch (error) {
    console.warn(`Could not read opportunities from ${name}:`, (error as Error).message);
  }
}

const readFeeds = async () => new Map((await db.query<{ name: string; content: Partial<Opportunities> | null; due: boolean }>(
  'SELECT name, content, next_check_at <= $1 AS due FROM feeds', [now()])).map(row => [row.name, row]));

/** Everything that is still open, from what each site returned last. */
export async function opportunities(): Promise<Opportunities> {
  let feeds = await readFeeds();
  const unread = Object.keys(SOURCES).filter(key => !feeds.has(key));
  if (unread.length) {
    await Promise.all(unread.map(refresh));
    feeds = await readFeeds();
  }
  const due = Object.keys(SOURCES).filter(key => feeds.get(key)?.due);
  if (due.length) after(() => Promise.all(due.map(refresh)));

  const contents = Object.keys(SOURCES).flatMap(key => feeds.get(key)?.content ?? []);
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  const newestFirst = (a: Job, b: Job) => (b.posted_at ?? '').localeCompare(a.posted_at ?? '');
  const byDeadline = (a: Hackathon, b: Hackathon) =>
    Number(b.open) - Number(a.open) || (a.ends_on ?? '9').localeCompare(b.ends_on ?? '9');
  return {
    jobs: contents.flatMap(content => content.jobs ?? [])
      .filter(job => (job.posted_at ?? today) > now(-60 * DAY))
      .sort(newestFirst)
      .filter(job => {
        const key = `${job.title} ${job.company}`.toLowerCase();
        return !seen.has(key) && seen.add(key);
      }),
    hackathons: contents.flatMap(content => content.hackathons ?? [])
      .filter(hackathon => !hackathon.ends_on || hackathon.ends_on >= today).sort(byDeadline),
    contests: contents.flatMap(content => content.contests ?? [])
      .filter((contest: Contest) => contest.starts_at > now()).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    missing: Object.keys(SOURCES).filter(key => !feeds.get(key)?.content).map(key => SOURCES[key].name),
  };
}
