import { db, Filter } from '@/server/db';
import { dateBounds } from '@/server/dates';
import { queryParams, route } from '@/server/http';

export const maxDuration = 300;

const PAGE = 1000;
const HEADERS = [
  'PR ID', 'Student Name', 'Student GitHub Username', 'Repository', 'Organization', 'PR Number', 'Title', 'Status',
  'GitHub State', 'Draft', 'Created At (UTC)', 'Merged At (UTC)', 'Closed At (UTC)', 'Merged By', 'Commits',
  'Additions', 'Deletions', 'Changed Files', 'PR URL',
];

const cell = (value: unknown) => {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const line = (values: unknown[]) => `${values.map(cell).join(',')}\r\n`;
const utc = (value: string | null) => value?.replace(/Z$/, '');

/** Reads and sends the export in pages, so its size is not limited by memory. */
async function* lines(studentId?: number, status?: string, dateFrom?: string, dateTo?: string) {
  yield line(HEADERS);
  let last: { created_at_github: string; id: number } | undefined;
  for (;;) {
    const filter = new Filter().between('p.created_at_github', dateBounds({ dateFrom, dateTo }));
    if (studentId) filter.and(`p.student_id = ${filter.value(studentId)}`);
    if (status) filter.and(`p.status = ${filter.value(status.toUpperCase())}`);
    if (last) filter.and(`(p.created_at_github, p.id) < (${filter.value(last.created_at_github)}, ${filter.value(last.id)})`);
    const rows = await db.query(
      `SELECT p.*, s.github_username, coalesce(nullif(s.display_name, ''), s.github_username) AS student_name
       FROM pull_requests p JOIN students s ON s.id = p.student_id ${filter}
       ORDER BY p.created_at_github DESC, p.id DESC LIMIT ${PAGE}`, filter.params);
    yield rows.map(pr => line([
      pr.github_id, pr.student_name, pr.github_username, pr.repository_full_name, pr.organization_name, pr.pr_number,
      pr.title, pr.status, pr.state, pr.is_draft ? 'Yes' : 'No', utc(pr.created_at_github), utc(pr.merged_at),
      utc(pr.closed_at), pr.merged_by, pr.commits, pr.additions, pr.deletions, pr.changed_files, pr.html_url,
    ])).join('');
    if (rows.length < PAGE) return;
    last = rows.at(-1) as typeof last;
  }
}

export const GET = route(async request => {
  const query = queryParams(request);
  const content = lines(query.id('student_id'), query.text('status'), query.text('date_from'), query.text('date_to'));
  // Read the first page before responding, so a database error is not hidden inside a finished download.
  const header = await content.next();
  const first = await content.next();
  const encoder = new TextEncoder();
  let ready = [header, first];
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = ready.shift() ?? await content.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename=campusmerge_contributions_${stamp}.csv`,
      'Cache-Control': 'no-cache',
    },
  });
});
