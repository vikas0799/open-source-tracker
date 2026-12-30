import { beforeEach, expect, it, vi } from 'vitest';
import * as route from '@/app/api/opportunities/route';
import type { Opportunities } from '@/types/opportunities';
import { db, now } from '../db';
import { lastDay } from '../opportunities';
import { call, DAY, HOUR, reset, runBackground } from './helpers';

const seconds = (offset: number) => Math.floor((Date.now() + offset) / 1000);
const POSTED = now(-2 * DAY);
const load = async () => (await call(route.GET, '/opportunities')).json as Opportunities;

const himalayas = (title: string, changes = {}) => ({
  guid: title, title, companyName: 'Acme', applicationLink: 'https://himalayas.app/jobs/1', pubDate: seconds(-DAY), expiryDate: seconds(DAY),
  employmentType: 'Intern', locationRestrictions: ['India'], ...changes,
});
const listed = (title: string, changes = {}) => ({
  id: title, title, company: 'Beta', url: 'https://remotive.com/1', location: 'Worldwide', openToIndia: 'yes', fresher: false, postedAt: POSTED, source: 'Remotive', ...changes,
});
const hackathon = (title: string, changes = {}) => ({
  id: title, title, organizer: 'Org', url: 'https://x.devpost.com/', location: 'Online', dates: 'Dec 01, 2026 - Jan 05, 2099', state: 'open', prize: '$0', themes: [], ...changes,
});

let answers: Record<string, () => unknown>;
let calls: string[];

beforeEach(async () => {
  await reset();
  calls = [];
  answers = {
    'himalayas.app': () => ({ jobs: [himalayas('Software Intern'), himalayas('Sales Intern'), himalayas('Old Developer Intern', { expiryDate: seconds(-DAY) }), { title: 'broken' }] }),
    'www.bitwiseschool.com': () => ({
      jobs: [listed('React Developer'), listed('Junior QA', { fresher: true }), listed('US only Developer', { openToIndia: 'no' }),
        listed('Bad link', { url: 'javascript:alert(1)' }), listed('Ancient role', { postedAt: now(-90 * DAY) })],
      hackathons: [hackathon('Later', { dates: 'Mar 01 - 05, 2099' }), hackathon('Upcoming', { state: 'upcoming' }), hackathon('Sooner', { prize: '$500' }), hackathon('Over', { dates: 'Jan 01, 2020' })],
    }),
    'codeforces.com': () => ({ status: 'OK', result: [
      { id: 2, name: 'Round 2', phase: 'BEFORE', startTimeSeconds: seconds(3 * DAY), durationSeconds: 7200 },
      { id: 1, name: 'Round 1', phase: 'FINISHED', startTimeSeconds: seconds(-DAY), durationSeconds: 7200 }] }),
    'leetcode.com': () => ({ data: { upcomingContests: [{ title: 'Weekly', titleSlug: 'weekly', startTime: seconds(DAY), duration: 5400 }] } }),
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const { hostname } = new URL(url);
    calls.push(hostname);
    return Response.json(answers[hostname]());
  }));
});

it('collects what is still open, in a useful order', async () => {
  const { jobs, hackathons, contests, missing } = await load();
  expect(jobs.map(job => [job.title, job.kind])).toEqual([['Software Intern', 'internship'], ['React Developer', 'job'], ['Junior QA', 'fresher']]);
  expect(hackathons.map(entry => [entry.title, entry.open, entry.prize])).toEqual([['Sooner', true, '$500'], ['Later', true, ''], ['Upcoming', false, '']]);
  expect(contests.map(contest => [contest.title, contest.minutes])).toEqual([['Weekly', 90], ['Round 2', 120]]);
  expect(missing).toEqual([]);
});

it('asks the sites again only when the stored lists are old, and never makes a visitor wait for it', async () => {
  await load();
  const first = calls.length;
  await load();
  await runBackground();
  expect(calls).toHaveLength(first);
  await db.query('UPDATE feeds SET next_check_at = $1', [now(-HOUR)]);
  answers['leetcode.com'] = () => ({ data: { upcomingContests: [] } });
  expect((await load()).contests).toHaveLength(2);
  await runBackground();
  expect((await load()).contests).toHaveLength(1);
});

it('keeps the last list of a site that stops answering, and names a site it could never read', async () => {
  answers['codeforces.com'] = () => { throw new TypeError('fetch failed'); };
  expect((await load()).missing).toEqual(['Codeforces']);
  await db.query('UPDATE feeds SET next_check_at = $1', [now(-HOUR)]);
  answers['www.bitwiseschool.com'] = () => ({ message: 'changed' });
  await load();
  await runBackground();
  const { hackathons, missing } = await load();
  expect(hackathons).toHaveLength(3);
  expect(missing).toEqual(['Codeforces']);
});

it.each([
  ['Nov 11, 2026 - Jan 11, 2027', '2027-01-11'], ['Jan 09 - 11, 2027', '2027-01-11'], ['Jan 09, 2027', '2027-01-09'],
  ['Dec 28 - Jan 03, 2027', '2027-01-03'], ['Soon', null], ['', null],
])('reads the last day of "%s"', (dates, day) => expect(lastDay(dates)).toBe(day));
