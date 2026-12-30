import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db, Filter, now } from '@/server/db';
import { clip, GitHubClient, GitHubError, GitHubNotFoundError, GitHubRateLimitError } from '@/server/github';
import { queryParams, readBody, route } from '@/server/http';
import { HttpError } from '@/server/http-error';
import { enqueueOne, startWorker } from '@/server/queue';
import { withMetrics } from '@/server/students';

export const maxDuration = 300;

export const GET = route(async request => {
  const query = queryParams(request);
  const page = query.int('page', 1, 1_000_000, 1);
  const limit = query.int('limit', 1, 100, 50);
  const active = query.flag('is_active', undefined);
  const search = query.text('q')?.trim().toLowerCase();

  const filter = new Filter();
  if (active !== undefined) filter.and(`is_active = ${filter.value(active)}`);
  if (search) {
    const term = filter.value(search);
    filter.and(`(strpos(lower(github_username), ${term}) > 0 OR strpos(lower(display_name), ${term}) > 0)`);
  }
  const [[{ total }], students] = await Promise.all([
    db.query(`SELECT count(*) AS total FROM students ${filter}`, filter.params),
    db.query(`SELECT * FROM students ${filter} ORDER BY created_at DESC, id
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`, filter.params),
  ]);
  return {
    items: await withMetrics(students, query.range()), total, page, limit, pages: Math.ceil(total / limit),
  };
});

const NewStudent = z.object({
  github_username: z.string().trim().min(1).max(100),
  display_name: z.string().max(150).nullish(),
});

export const POST = route(async request => {
  const startedAt = Date.now();
  const { github_username: username, display_name: displayName } = await readBody(request, NewStudent);
  const duplicate = new HttpError(400, `Student with GitHub username '${username}' already exists.`);
  const existing = await db.query('SELECT 1 FROM students WHERE lower(github_username) = lower($1)', [username]);
  if (existing.length) throw duplicate;

  let profile: { login: string; id: number | null; name: string | null; html_url: string };
  try {
    profile = await new GitHubClient().getUser(username);
  } catch (error) {
    if (error instanceof GitHubNotFoundError) {
      throw new HttpError(404, `GitHub account '${username}' was not found. Please verify the username.`);
    }
    if (error instanceof GitHubRateLimitError) {
      // Do not block the teacher while GitHub's limit resets.
      profile = { login: username, id: null, name: username, html_url: `https://github.com/${username}` };
    } else if (error instanceof GitHubError) {
      throw new HttpError(502, `Failed to validate account with GitHub: ${error.message}`);
    } else {
      throw error;
    }
  }

  const [student, jobId] = await db.transaction(async tx => {
    const [row] = await tx.query(
      `INSERT INTO students (github_username, github_user_id, display_name, profile_url, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, TRUE, $5, $5) RETURNING *`,
      [profile.login, profile.id, displayName || (profile.name && clip(profile.name, 150)), profile.html_url, now()]);
    return [row, await enqueueOne(tx, row.id, true)] as const;
  }).catch(error => {
    // The same person was added twice at once, or under a former username.
    throw (error as { code?: string }).code === '23505' ? duplicate : error;
  });
  startWorker(startedAt);
  const [body] = await withMetrics([student]);
  return NextResponse.json({ ...body, sync_job_id: jobId }, { status: 201 });
});
