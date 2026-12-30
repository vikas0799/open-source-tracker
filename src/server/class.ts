import { z } from 'zod';
import type { ClassList, ClassMember } from '@/types/class';
import { db, type Db } from './db';

const blank = (text: string) => /^(-|\.|#?n\/?a)?$/i.test(text);

/** Accepts a username or the address of a profile page. */
const username = (label: string, address: RegExp) => z.string().trim().max(300).nullish().transform((value, context) => {
  if (!value || blank(value)) return null;
  const name = address.exec(value)?.[1] ?? value;
  if (/^[\w.-]{1,100}$/.test(name)) return name;
  context.addIssue({ code: 'custom', message: `Enter a ${label} username or profile link.` });
  return z.NEVER;
});

/** Students type these links themselves, so only web addresses are accepted. */
const website = z.string().trim().max(500).nullish().transform((value, context) => {
  if (!value || blank(value)) return null;
  const address = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  const url = URL.canParse(address) ? new URL(address) : null;
  if (url && /^https?:$/.test(url.protocol) && url.hostname.includes('.') && !url.username) return url.href;
  context.addIssue({ code: 'custom', message: 'Enter a web address, such as https://example.com.' });
  return z.NEVER;
});

export const Entry = z.object({
  batch: z.int().min(2000).max(2100),
  uid: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(150),
  campus: z.string().trim().max(60).nullish().transform(value => value || null),
  github: username('GitHub', /github\.com\/([\w-]+)/i),
  codeforces: username('Codeforces', /codeforces\.com\/profile\/([\w.-]+)/i),
  leetcode: username('LeetCode', /leetcode\.com\/(?:u\/)?([\w.-]+)/i),
  portfolio: website,
});

const RESULTS = {
  codeforces: ['found', 'rating', 'max_rating', 'title', 'solved', 'seen_at', 'recount', 'checked_at'],
  leetcode: ['found', 'easy', 'medium', 'hard', 'rating', 'rank', 'checked_at'],
};

/** Adds students, and replaces the details of those already in the same batch with the same UID. */
export async function saveClass(entries: z.infer<typeof Entry>[], tx: Db = db) {
  // Results belong to a username, so a corrected one starts empty.
  const results = Object.entries(RESULTS).flatMap(([site, names]) => names.map(name =>
    `${site}_${name} = CASE WHEN lower(m.${site}) = lower(excluded.${site}) THEN m.${site}_${name} END`));
  const saved = await tx.query(
    `INSERT INTO class_members AS m (batch, uid, name, campus, github, codeforces, leetcode, portfolio)
     SELECT DISTINCT ON (batch, uid) batch, uid, name, campus, github, codeforces, leetcode, portfolio
     FROM jsonb_to_recordset($1::jsonb) AS r(batch int, uid text, name text, campus text, github text, codeforces text,
       leetcode text, portfolio text)
     ON CONFLICT (batch, uid) DO UPDATE SET name = excluded.name, campus = excluded.campus, github = excluded.github,
       codeforces = excluded.codeforces, leetcode = excluded.leetcode, portfolio = excluded.portfolio, ${results.join(', ')}
     RETURNING id`, [JSON.stringify(entries)]);
  return saved.length;
}

export async function listClass(): Promise<ClassList> {
  const [students, [state], counts] = await Promise.all([
    db.query<ClassMember>(
      `SELECT id, batch, uid, name, campus, github, portfolio, codeforces, codeforces_found, codeforces_rating,
         codeforces_max_rating, codeforces_title, codeforces_solved, leetcode, leetcode_found, leetcode_easy,
         leetcode_medium, leetcode_hard, leetcode_rating, leetcode_rank
       FROM class_members ORDER BY batch, lower(name), id`),
    db.query<Pick<ClassList, 'waiting' | 'updated_at'>>(
      `SELECT count(*) FILTER (WHERE codeforces IS NOT NULL AND (codeforces_checked_at IS NULL OR codeforces_found AND codeforces_solved IS NULL)
           OR leetcode IS NOT NULL AND leetcode_checked_at IS NULL) AS waiting,
         greatest(max(codeforces_checked_at), max(leetcode_checked_at)) AS updated_at
       FROM class_members`),
    db.query("SELECT name, content FROM feeds WHERE name IN ('leetcode-questions', 'codeforces-questions')"),
  ]);
  const count = (name: string) => counts.find(row => row.name === name)?.content ?? null;
  return { students, ...state, questions: { leetcode: count('leetcode-questions'), codeforces: count('codeforces-questions') } };
}
