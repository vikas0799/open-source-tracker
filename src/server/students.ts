import { COUNTS, percentage } from './analytics';
import { db, Filter, type Row } from './db';
import { dateBounds, type DateRange } from './dates';
import { HttpError } from './http-error';

const NO_COUNTS = { total: 0, merged: 0, open: 0, closed: 0 };

/** Adds pull request totals for the period and for today to a page of students. */
export async function withMetrics(students: Row[], range: DateRange = {}) {
  if (!students.length) return [];
  const count = async (period: DateRange) => {
    const filter = new Filter();
    filter.and(`p.student_id = ANY(${filter.value(students.map(student => student.id))}::int[])`)
      .between('p.created_at_github', dateBounds(period));
    const rows = await db.query(
      `SELECT p.student_id, ${COUNTS} FROM pull_requests p ${filter} GROUP BY p.student_id`, filter.params);
    return new Map(rows.map(row => [row.student_id, row]));
  };
  const [periods, todays] = await Promise.all([count(range), count({ dateRange: 'today' })]);
  return students.map(student => {
    const period = periods.get(student.id) ?? NO_COUNTS;
    const today = todays.get(student.id) ?? NO_COUNTS;
    return {
      id: student.id,
      github_username: student.github_username,
      github_user_id: student.github_user_id,
      display_name: student.display_name,
      profile_url: student.profile_url,
      is_active: student.is_active,
      created_at: student.created_at,
      updated_at: student.updated_at,
      last_synced_at: student.last_synced_at,
      sync_job_id: null as number | null,
      total_prs: period.total,
      merged_prs: period.merged,
      open_prs: period.open,
      closed_unmerged_prs: period.closed,
      merge_percentage: percentage(period.merged, period.total),
      prs_today: today.total,
      merged_today: today.merged,
      open_today: today.open,
      closed_unmerged_today: today.closed,
    };
  });
}

export async function findStudent(id: number) {
  const [student] = await db.query('SELECT * FROM students WHERE id = $1', [id]);
  if (!student) throw new HttpError(404, 'Student not found.');
  return student;
}
