import { db, Filter } from './db';
import { dateBounds, isoDay, resolveZone, startOfDay, startOfWeek, toLocal, type DateRange } from './dates';
import { HttpError } from './http-error';

const DAY = 86_400_000;

export const round = (value: number, digits: number) => Number(value.toFixed(digits));
export const percentage = (part: number, total: number) => (total ? round((100 * part) / total, 1) : 0);

/** Status totals, for any query where `p` is pull_requests. */
export const COUNTS = `count(*) AS total,
  count(*) FILTER (WHERE p.status = 'MERGED') AS merged,
  count(*) FILTER (WHERE p.status = 'OPEN') AS open,
  count(*) FILTER (WHERE p.status = 'CLOSED_UNMERGED') AS closed`;

const ACTIVE_PRS = 'pull_requests p JOIN students s ON s.id = p.student_id';

const activeFilter = (range: DateRange) =>
  new Filter().and('s.is_active').between('p.created_at_github', dateBounds(range));

export async function dashboardSummary(range: DateRange, compact = false) {
  const filter = activeFilter(range);
  const [row] = await db.query(
    `SELECT ${COUNTS}, (SELECT count(*) FROM students WHERE is_active) AS students
       ${compact ? '' : `, count(DISTINCT p.repository_full_name) AS repositories,
       count(DISTINCT p.organization_name) AS organizations, coalesce(sum(p.additions), 0) AS additions,
       coalesce(sum(p.deletions), 0) AS deletions, coalesce(sum(p.changed_files), 0) AS files,
       (SELECT max(finished_at) FROM sync_logs WHERE status = 'SUCCESS') AS last_sync`}
     FROM ${ACTIVE_PRS} ${filter}`, filter.params);
  const summary = {
    total_students: row.students,
    total_prs: row.total,
    merged_prs: row.merged,
    open_prs: row.open,
    closed_unmerged_prs: row.closed,
    merge_percentage: percentage(row.merged, row.total),
  };
  if (compact) return summary;
  const todayFilter = activeFilter({ dateRange: 'today', timezone: range.timezone });
  const [today] = await db.query(`SELECT ${COUNTS} FROM ${ACTIVE_PRS} ${todayFilter}`, todayFilter.params);
  return {
    ...summary,
    prs_today: today.total,
    merged_today: today.merged,
    open_today: today.open,
    closed_unmerged_today: today.closed,
    total_repositories: row.repositories,
    total_organizations: row.organizations,
    total_additions: row.additions,
    total_deletions: row.deletions,
    total_changed_files: row.files,
    last_synced_at: row.last_sync,
  };
}

export async function leaderboard(limit: number, sortBy: string, range: DateRange) {
  const params: unknown[] = [];
  // Aggregate before joining, to keep students with no pull requests in the period.
  const period = `SELECT student_id, ${COUNTS} FROM pull_requests p
    ${new Filter(params).between('created_at_github', dateBounds(range))} GROUP BY student_id`;
  const today = `SELECT student_id, count(*) AS total FROM pull_requests p
    ${new Filter(params).between('created_at_github', dateBounds({ dateRange: 'today', timezone: range.timezone }))}
    GROUP BY student_id`;
  const rows = await db.query(
    `SELECT s.*, coalesce(period.total, 0) AS total, coalesce(period.merged, 0) AS merged,
       coalesce(period.open, 0) AS open, coalesce(period.closed, 0) AS closed, coalesce(today.total, 0) AS today
     FROM students s LEFT JOIN (${period}) period ON period.student_id = s.id
     LEFT JOIN (${today}) today ON today.student_id = s.id
     WHERE s.is_active
     ORDER BY ${sortBy === 'total' ? 'total DESC, merged DESC' : 'merged DESC, total DESC'}, s.id
     LIMIT ${limit}`, params);
  return rows.map(row => ({
    student_id: row.id,
    github_username: row.github_username,
    display_name: row.display_name || row.github_username,
    profile_url: row.profile_url,
    total_prs: row.total,
    merged_prs: row.merged,
    open_prs: row.open,
    closed_unmerged_prs: row.closed,
    merge_percentage: percentage(row.merged, row.total),
    prs_today: row.today,
    last_synced_at: row.last_synced_at,
  }));
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Groups by local creation time. Merged counts describe the same pull requests. */
export async function activityTimeline(range: DateRange, days?: number) {
  const zone = resolveZone(range.timezone);
  const today = startOfDay(toLocal(Date.now(), zone));
  const key = (range.dateRange ?? '').toLowerCase().trim().replaceAll(' ', '_');
  const consecutive = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i * DAY);

  let unit = 'day';
  let label = isoDay;
  let slots: number[] = []; // every bucket to show, including empty ones
  if (days !== undefined) {
    const start = today - (days - 1) * DAY;
    range = { ...range, dateFrom: isoDay(start), dateTo: isoDay(today) };
    slots = consecutive(start, days);
  } else if (range.dateFrom || range.dateTo) {
    // Custom ranges can be very long, so days without activity are left out.
  } else if (key === 'today') {
    unit = 'hour';
    label = local => `${new Date(local).toISOString().slice(11, 13)}:00`;
    slots = Array.from({ length: 24 }, (_, hour) => today + hour * 3_600_000);
  } else if (key === 'this_week') {
    label = local => `${WEEKDAYS[new Date(local).getUTCDay()]} (${isoDay(local).slice(5)})`;
    slots = consecutive(startOfWeek(today), 7);
  } else if (key === 'this_month') {
    const date = new Date(today);
    const first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
    slots = consecutive(first, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate());
  } else if (key === 'this_year') {
    unit = 'month';
    label = local => MONTHS[new Date(local).getUTCMonth()];
    slots = MONTHS.map((_, month) => Date.UTC(new Date(today).getUTCFullYear(), month, 1));
  } else if (['', 'all', 'all_time', '1y'].includes(key)) {
    unit = 'month';
    label = local => isoDay(local).slice(0, 7);
  }

  const filter = activeFilter({ ...range, timezone: zone });
  const bucket = `date_trunc('${unit}', timezone(${filter.value(zone)}::text, timezone('UTC', p.created_at_github)))`;
  const rows = await db.query(
    `SELECT bucket, ${COUNTS.replaceAll('p.', '')} FROM (
       SELECT ${bucket} AS bucket, p.status FROM ${ACTIVE_PRS} ${filter}
     ) prs GROUP BY bucket ORDER BY bucket`, filter.params);
  const timeline = new Map(slots.map(slot => [label(slot), { date: label(slot), created: 0, merged: 0, closed_unmerged: 0 }]));
  for (const row of rows) {
    const date = label(Date.parse(row.bucket));
    timeline.set(date, { date, created: row.total, merged: row.merged, closed_unmerged: row.closed });
  }
  return [...timeline.values()];
}

async function top(column: 'repository_full_name' | 'organization_name', range: DateRange) {
  const filter = activeFilter(range).and(`p.${column} IS NOT NULL`);
  return db.query<{ name: string; total: number; merged: number }>(
    `SELECT p.${column} AS name, ${COUNTS} FROM ${ACTIVE_PRS} ${filter}
     GROUP BY p.${column} ORDER BY total DESC, name LIMIT 8`, filter.params);
}

export async function topRepositories(range: DateRange) {
  return (await top('repository_full_name', range))
    .map(row => ({ repository: row.name, total_prs: row.total, merged_prs: row.merged }));
}

export async function topOrganizations(range: DateRange) {
  return (await top('organization_name', range))
    .map(row => ({ organization: row.name, total_prs: row.total, merged_prs: row.merged }));
}

type Breakdown = { total: number; merged: number; open: number; closed_unmerged: number };

export async function studentStatistics(studentId: number, range: DateRange, filterBy: string) {
  const [student] = await db.query('SELECT * FROM students WHERE id = $1', [studentId]);
  if (!student) throw new HttpError(404, 'Student not found.');

  const bounds = dateBounds(range);
  const own = () => {
    const filter = new Filter();
    return filter.and(`p.student_id = ${filter.value(studentId)}`);
  };
  const filter = own().between(filterBy === 'merged' ? 'p.merged_at' : 'p.created_at_github', bounds);
  const mergedInPeriod = own().and("p.status = 'MERGED'").and('p.merged_at IS NOT NULL').between('p.merged_at', bounds);
  const [prs, [overall], [merged], [log]] = await Promise.all([
    db.query(
      `SELECT p.status, p.additions, p.deletions, p.changed_files, p.repository_full_name, p.organization_name,
         p.created_at_github FROM pull_requests p ${filter} ORDER BY p.id`, filter.params),
    db.query(`SELECT ${COUNTS} FROM pull_requests p WHERE p.student_id = $1`, [studentId]),
    db.query(`SELECT count(*) AS total FROM pull_requests p ${mergedInPeriod}`, mergedInPeriod.params),
    db.query('SELECT * FROM sync_logs WHERE student_id = $1 ORDER BY started_at DESC, id DESC LIMIT 1', [studentId]),
  ]);

  const total: Breakdown = { total: 0, merged: 0, open: 0, closed_unmerged: 0 };
  const repositories = new Map<string, Breakdown>();
  const organizations = new Map<string, Breakdown>();
  const days = new Map<string, Breakdown>();
  const PERSONAL = 'Independent / Personal';
  const code = { additions: 0, deletions: 0, files: 0 };
  const entry = (map: Map<string, Breakdown>, key: string) => {
    if (!map.has(key)) map.set(key, { total: 0, merged: 0, open: 0, closed_unmerged: 0 });
    return map.get(key)!;
  };
  for (const pr of prs) {
    code.additions += pr.additions;
    code.deletions += pr.deletions;
    code.files += pr.changed_files;
    for (const group of [
      total,
      entry(repositories, pr.repository_full_name),
      entry(organizations, pr.organization_name || PERSONAL),
      entry(days, pr.created_at_github.slice(0, 10)),
    ]) {
      group.total++;
      if (pr.status === 'MERGED') group.merged++;
      else if (pr.status === 'OPEN') group.open++;
      else group.closed_unmerged++;
    }
  }
  const largestFirst = <T extends Breakdown>(rows: T[]) => rows.sort((a, b) => b.total - a.total);

  return {
    student_id: student.id,
    github_username: student.github_username,
    display_name: student.display_name,
    profile_url: student.profile_url,
    is_active: student.is_active,
    last_synced_at: student.last_synced_at,
    total_prs: total.total,
    merged_prs: total.merged,
    open_prs: total.open,
    closed_unmerged_prs: total.closed_unmerged,
    merge_percentage: percentage(total.merged, total.total),
    unique_repositories: repositories.size,
    unique_organizations: organizations.size - (organizations.has(PERSONAL) ? 1 : 0),
    prs_merged_in_period: merged.total,
    prs_currently_open_overall: overall.open,
    total_additions: code.additions,
    total_deletions: code.deletions,
    total_changed_files: code.files,
    filter_by: filterBy,
    date_range: range.dateRange ?? null,
    repositories: largestFirst([...repositories].map(([repository, counts]) => ({ repository, ...counts }))),
    organizations: largestFirst([...organizations].map(([organization, counts]) => ({ organization, ...counts }))),
    daily_timeline: [...days].sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, { total: created, merged: done, open }]) => ({ date, created, merged: done, open })),
    sync_info: {
      last_successful_sync: student.last_synced_at,
      last_attempted_sync: log?.started_at ?? null,
      status: log?.status ?? 'NEVER_SYNCED',
      total_stored: overall.total,
      new_prs: log?.new_pr_count ?? 0,
      updated_prs: log?.updated_pr_count ?? 0,
      is_complete: log?.is_complete ?? true,
      error_message: log?.error_message ?? null,
    },
  };
}
