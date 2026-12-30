import { z } from 'zod';
import { COUNTS, MONTHS } from './analytics';
import { comparison } from './comparison';
import { db, Filter, type Row } from './db';
import { dateBounds } from './dates';

/** Bounded, read-only reports. The language model picks one of these. It never writes SQL or sees results. */
export const REPORTS = ['summary', 'ranking', 'inactive', 'improving', 'repositories', 'sync', 'help', 'unsupported'] as const;

const WINDOWS = {
  today: 'today', '7d': 'last 7 days', '14d': 'last 14 days', '30d': 'last 30 days', '90d': 'last 90 days',
  this_week: 'this week', this_month: 'this month', this_year: 'this year', all: 'all time',
};
type Period = keyof typeof WINDOWS;
export const PERIODS = Object.keys(WINDOWS) as [Period, ...Period[]];

/** Label, and the value to rank by, computed from the counts below. */
const METRICS = {
  total: ['PRs created', 'c.total'],
  merged: ['merged PRs', 'c.merged'],
  open: ['open PRs', 'c.open'],
  closed: ['closed unmerged PRs', 'c.closed'],
  merge_rate: ['merge rate', '100.0 * c.merged / nullif(c.total, 0)'],
  closed_rate: ['closed unmerged rate', '100.0 * c.closed / nullif(c.total, 0)'],
};
type Metric = keyof typeof METRICS;
export const METRIC_NAMES = Object.keys(METRICS) as [Metric, ...Metric[]];

export const Plan = z.strictObject({
  report: z.enum(REPORTS),
  period: z.enum(PERIODS),
  metric: z.enum(METRIC_NAMES),
  students: z.array(z.string()),
  limit: z.int(),
  guidance: z.string(),
});
export type Plan = z.infer<typeof Plan>;

export interface Answer {
  answer: string;
  rows: { label: string; value: string; student_id?: number }[];
  choices?: { label: string; username: string; question: string }[];
  comparison?: unknown;
}

const WORD = "[\\p{L}\\p{M}\\p{N}_.'’-]+";
const NAME = `(@?${WORD}(?:\\s+${WORD}){0,3}?)`;
const VERSUS = new RegExp(
  `^(?:compare\\s+)?${NAME}\\s+(?:vs\\.?|versus)\\s+${NAME}(?:\\s+compare(?: their)?)?`
  + '(?:\\s+(?:in |for )?(?:the )?(last (?:1 week|week|7 days|14 days|30 days|90 days)'
  + '|this week|this month|this year|all time|today))?(?:\\s+performance)?$', 'iu');
const SPOKEN_PERIODS: Record<string, Period> = {
  'last 1 week': '7d', 'last week': '7d', 'last 7 days': '7d', 'last 14 days': '14d', 'last 30 days': '30d',
  'last 90 days': '90d', 'this week': 'this_week', 'this month': 'this_month', 'this year': 'this_year',
  today: 'today', 'all time': 'all',
};
const PRESETS: Record<string, [Plan['report'], Period, string[]]> = {
  'summarize the last 7 days': ['summary', '7d', []],
  'who has the most merged prs this month': ['ranking', 'this_month', []],
  'who opened no prs in 14 days': ['inactive', '14d', []],
  'who improved most in 7 days': ['improving', '7d', []],
  'summarize this student': ['summary', 'all', ['$current']],
  'show this student’s top repositories': ['repositories', 'all', ['$current']],
};

/** Recognizes direct comparisons and the suggested questions without calling the model. */
export function shortcut(question: string): Plan | undefined {
  let text = question.trim().split(/\s+/).join(' ').replace(/[?.!]+$/, '').replace(/\s+compare$/i, '');
  if (/^compare\s+/i.test(text)) text = text.replace(/\s+(?:and|with|to)\s+/i, ' vs ');
  const match = VERSUS.exec(text);
  if (match) {
    const [, left, right, period = 'all time'] = match;
    return {
      report: 'summary', period: SPOKEN_PERIODS[period.toLowerCase()], metric: 'total',
      students: [left, right], limit: 2, guidance: '',
    };
  }
  const key = question.toLowerCase().replace(/[?.!]+$/, '');
  if (!Object.hasOwn(PRESETS, key)) return undefined;
  const [report, period, students] = PRESETS[key];
  return { report, period, metric: 'merged', students, limit: 5, guidance: '' };
}

const nothing = (answer: string): Answer => ({ answer, rows: [] });

/** A first name must be unique. An explicit @handle matches usernames only. */
async function resolve(plan: Plan, current?: number): Promise<number[] | Answer> {
  const names = plan.students;
  if (names.length > 4) return nothing('Compare up to four students at a time.');
  const ids: number[] = [];
  for (const [index, raw] of names.entries()) {
    if (raw === '$current') {
      if (!current) return nothing('Open a student profile or enter their name.');
      ids.push(current);
      continue;
    }
    const name = raw.trim().split(/\s+/).join(' ');
    const target = name.replace(/^@/, '').toLowerCase();
    if (!target || target.length > 150) return nothing('Enter a name or GitHub username for each student.');
    // Matches complete leading words only. "Sam" must never silently select "Samuel".
    const byName = name.startsWith('@') ? ''
      : "OR lower(trim(display_name)) = $1 OR starts_with(lower(trim(display_name)), $1 || ' ')";
    const matches = await db.query(
      `SELECT id, github_username, display_name FROM students
       WHERE is_active AND (lower(github_username) = $1::text ${byName}) ORDER BY lower(github_username) LIMIT 7`, [target]);
    if (!matches.length) {
      return nothing(`No active student matches “${name}”. Check the spelling or try their @username.`);
    }
    if (matches.length > 1) {
      if (plan.report !== 'summary' || names.length !== 2 || names.includes('$current')) {
        return nothing(`Which “${name}” do you mean? Use their @username.`);
      }
      return {
        answer: `Which “${name}” do you mean?${matches.length > 6
          ? ' Showing six matches. Enter a full name to narrow the list.' : ''}`,
        rows: [],
        choices: matches.slice(0, 6).map(student => {
          const pair = names.with(index, `@${student.github_username}`);
          return {
            label: student.display_name || student.github_username, username: student.github_username,
            question: `${pair[0]} vs ${pair[1]} ${WINDOWS[plan.period]}`,
          };
        }),
      };
    }
    ids.push(matches[0].id);
  }
  if (new Set(ids).size !== ids.length) {
    return nothing('Those names match the same student. Choose two different students.');
  }
  return ids;
}

const prs = (count: number) => (count === 1 ? '1 PR' : `${count} PRs`);
const line = (student: Row, value: string) => ({ label: `@${student.github_username}`, value, student_id: student.id });
const summarize = (row: Row) => `${row.total} created · ${row.merged} merged · ${row.open} open · ${row.closed} closed unmerged`
  + (row.total ? ` · ${(100 * row.merged / row.total).toFixed(1)}% merge rate` : '');

function syncTime({ last_synced_at: value }: Row) {
  if (!value) return 'Never synced';
  const [, year, month, day, time] = /^(\d+)-(\d+)-(\d+)T(\d+:\d+)/.exec(value)!;
  return `${day} ${MONTHS[+month - 1]} ${year}, ${time} UTC`;
}

export async function answerReport(plan: Plan, currentStudent?: number): Promise<Answer> {
  const limit = Math.min(20, Math.max(1, plan.limit));
  const ids = await resolve(plan, currentStudent);
  if (!Array.isArray(ids)) return ids;

  const selected = (filter: Filter, column: string) =>
    (ids.length ? filter.and(`${column} = ANY(${filter.value(ids)}::int[])`) : filter);
  const students = selected(new Filter().and('s.is_active'), 's.id');

  if (plan.report === 'sync') {
    const rows = await db.query(
      `SELECT s.* FROM students s ${students} ORDER BY s.last_synced_at NULLS FIRST, s.id LIMIT ${limit}`, students.params);
    return {
      answer: rows.length ? 'Last successful sync, oldest first.' : 'No matching active students.',
      rows: rows.map(student => line(student, syncTime(student))),
    };
  }

  const period = plan.report === 'improving' && plan.period === 'all' ? '7d' : plan.period;
  const window = WINDOWS[period];
  const bounds = dateBounds({ dateRange: period });

  if (plan.report === 'improving') {
    const start = Date.parse(bounds.start!);
    const end = Math.min(Date.parse(bounds.end!), Date.now());
    const filter = selected(new Filter().and('s.is_active'), 's.id').between('p.created_at_github', {
      start: new Date(2 * start - end).toISOString(), end: new Date(end).toISOString(),
    });
    const middle = filter.value(bounds.start);
    const rows = await db.query(
      `SELECT * FROM (
         SELECT s.id, s.github_username, count(*) FILTER (WHERE p.created_at_github >= ${middle})
           - count(*) FILTER (WHERE p.created_at_github < ${middle}) AS gain
         FROM students s JOIN pull_requests p ON p.student_id = s.id ${filter} GROUP BY s.id
       ) change WHERE gain > 0 ORDER BY gain DESC, id LIMIT ${limit}`, filter.params);
    return {
      answer: rows.length ? `Increase in PRs created · ${window} vs the preceding equal period.`
        : `No increase in recorded PRs for ${window}.`,
      rows: rows.map(student => line(student, `+${prs(student.gain)}`)),
    };
  }

  if (plan.report === 'summary' && ids.length >= 2) {
    const profiles = await db.query(`SELECT s.* FROM students s ${students}`, students.params);
    if (profiles.length !== ids.length) {
      return nothing('One of these profiles is unavailable. Check the active student list.');
    }
    return comparison(profiles, ids, selected(new Filter(), 'p.student_id').between('p.created_at_github', bounds), window);
  }

  if (plan.report === 'repositories') {
    const filter = selected(new Filter().and('s.is_active'), 's.id').between('p.created_at_github', bounds);
    const rows = await db.query(
      `SELECT p.repository_full_name AS repo, count(*) AS total FROM pull_requests p JOIN students s ON s.id = p.student_id
       ${filter} GROUP BY repo ORDER BY total DESC, repo LIMIT ${limit}`, filter.params);
    return {
      answer: rows.length ? `Repositories by PRs created · ${window}.` : `No recorded PRs · ${window}.`,
      rows: rows.map(row => ({ label: row.repo, value: prs(row.total) })),
    };
  }

  // Counts per active student, keeping those without pull requests.
  const counted = students;
  const inWindow = new Filter(counted.params).between('p.created_at_github', bounds);
  const base = `SELECT s.id, s.github_username, s.last_synced_at, coalesce(c.total, 0) AS total,
      coalesce(c.merged, 0) AS merged, coalesce(c.open, 0) AS open, coalesce(c.closed, 0) AS closed
    FROM students s LEFT JOIN (SELECT p.student_id, ${COUNTS} FROM pull_requests p ${inWindow} GROUP BY p.student_id) c
      ON c.student_id = s.id ${counted}`;

  if (plan.report === 'inactive') {
    const idle = await db.query(`SELECT * FROM (${base}) c WHERE total = 0 ORDER BY github_username`, counted.params);
    // A missing sync is not evidence of inactivity.
    const synced = idle.filter(student => student.last_synced_at);
    const unknown = idle.length - synced.length;
    const shown = synced.slice(0, limit);
    return {
      answer: `${synced.length} synced ${synced.length === 1 ? 'student' : 'students'} with no recorded PRs · ${window}.`
        + (unknown ? ` Excluded ${unknown} never synced.` : '')
        + (shown.length < synced.length ? ` Showing ${shown.length}.` : ''),
      rows: shown.map(student => line(student, syncTime(student))),
    };
  }

  if (plan.report === 'ranking') {
    const [name, expression] = METRICS[plan.metric];
    const rows = await db.query(
      `SELECT * FROM (SELECT c.*, ${expression} AS score FROM (${base}) c) ranked
       WHERE score > 0 ORDER BY score DESC, total DESC, id LIMIT ${limit}`, counted.params);
    return {
      answer: rows.length ? `Ranked by ${name} · ${window}. Based on PR creation date.`
        : `No students above zero for ${name} · ${window}.`,
      rows: rows.map(student => line(student, plan.metric.endsWith('_rate')
        ? `${student.score.toFixed(1)}% of ${prs(student.total)}` : prs(student.score))),
    };
  }

  const rows = await db.query(`${base} ORDER BY s.github_username`, counted.params);
  if (ids.length) {
    return {
      answer: rows.length ? `PRs created · ${window}.` : 'No matching active students.',
      rows: rows.map(row => line(row, row.total || row.last_synced_at ? summarize(row) : 'Never synced')),
    };
  }
  if (!rows.length) return nothing('There are no active students yet.');
  const sum = (column: string) => rows.reduce((total, row) => total + row[column], 0);
  const totals = { total: sum('total'), merged: sum('merged'), open: sum('open'), closed: sum('closed') };
  return nothing(`Class summary · ${window}\n${rows.filter(row => row.last_synced_at).length} of ${rows.length}`
    + ` active students synced.\n${summarize(totals)}`);
}
