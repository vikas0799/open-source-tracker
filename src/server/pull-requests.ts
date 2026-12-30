import type { NextRequest } from 'next/server';
import { db, Filter } from './db';
import { dateBounds } from './dates';
import { queryParams } from './http';

const COLUMNS = `id, github_id, github_node_id, student_id, repository_full_name, repository_owner, repository_name,
  organization_name, pr_number, title, html_url, state, status, is_draft, author_username, created_at_github,
  updated_at_github, closed_at, merged_at, merged_by, base_branch, head_branch, commits, additions, deletions,
  changed_files, comments, review_comments, last_checked_at`;

const SORTS: Record<string, string> = {
  merged: 'merged_at', repository: 'repository_full_name', additions: 'additions',
};

/** Filtered, paginated pull requests from the local database. */
export async function listPullRequests(request: NextRequest, defaults: { studentId?: number; limit: number }) {
  const query = queryParams(request);
  const page = query.int('page', 1, 1_000_000, 1);
  const limit = query.int('limit', 1, 100, defaults.limit);
  const status = query.text('status');
  const organization = query.text('organization');
  const repository = query.text('repository');
  const requested = query.text('sort_by') ?? '';
  const sort = Object.hasOwn(SORTS, requested) ? SORTS[requested] : 'created_at_github';
  const direction = `${query.text('order')?.toLowerCase() === 'asc' ? 'ASC' : 'DESC'}${sort === 'merged_at' ? ' NULLS LAST' : ''}`;

  const filter = new Filter();
  if (defaults.studentId) filter.and(`student_id = ${filter.value(defaults.studentId)}`);
  if (status) filter.and(`status = ${filter.value(status.toUpperCase())}`);
  if (organization) filter.and(`lower(organization_name) = ${filter.value(organization.toLowerCase().trim())}`);
  if (repository) filter.and(`lower(repository_full_name) = ${filter.value(repository.toLowerCase().trim())}`);
  filter.between(query.text('filter_by') === 'merged' ? 'merged_at' : 'created_at_github', dateBounds(query.range()));

  const [[{ total }], items] = await Promise.all([
    db.query(`SELECT count(*) AS total FROM pull_requests ${filter}`, filter.params),
    db.query(`SELECT ${COLUMNS} FROM pull_requests ${filter} ORDER BY ${sort} ${direction}, id DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`, filter.params),
  ]);
  return { items, total, page, limit, total_pages: Math.max(1, Math.ceil(total / limit)) };
}
