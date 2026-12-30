import { COUNTS, percentage, round } from './analytics';
import { db, type Filter, type Row } from './db';
import programHistory from './program-history.json';

/** Program name → year, term or cohort → source reference, by lowercase GitHub owner. */
type Programs = Record<string, Record<string, string>>;
const PROGRAMS = programHistory as Record<string, Programs>;

interface Credit { repo: string; stars: number | null; credited: number; points: number }
interface Activity { total: number; merged: number; open: number; closed: number; credits: Credit[] }
interface Owner { name: string; activity: Record<number, Activity>; programs: Programs; program_years: number }
interface Project { level: number; repo: string; merged: number; stars: number | null; activity: Activity }

/** Counts a year once, even when several programs or terms overlap. */
const programYears = (programs: Programs) =>
  new Set(Object.values(programs).flatMap(rounds => Object.keys(rounds).map(period => period.slice(0, 4)))).size;

const reachLevel = (years: number, stars: number | null) =>
  Math.min(5, Math.max(years, [100, 500, 1000, 5000, 10000].filter(cutoff => (stars ?? 0) >= cutoff).length));

/** Credits the 20 merges with the highest reach, regardless of how many owners are displayed. */
function score(merged: number, closed: number, projects: Project[]) {
  if (!(merged + closed)) return { score: null, points: null };
  let remaining = 20;
  let units = 0;
  for (const { level, repo, merged: count, stars, activity } of
    projects.sort((a, b) => b.level - a.level || (a.repo < b.repo ? -1 : 1))) {
    if (!level || !remaining) break;
    const credited = Math.min(count, remaining);
    remaining -= credited;
    units += credited * level;
    activity.credits.push({ repo, stars, credited, points: credited * level / 50 });
  }
  const points = {
    acceptance: round(2 * merged / (merged + closed), 2),
    volume: Math.min(merged, 10) / 10,
    reach: units / 50,
  };
  return { score: round(points.acceptance + points.volume + points.reach, 2), points };
}

/** Side-by-side report. `filter` already limits `p` to these students and the creation window. */
export async function comparison(profiles: Row[], ids: number[], filter: Filter, window: string) {
  const [groups, samples] = await Promise.all([
    db.query(
      `SELECT p.student_id, lower(p.repository_owner) AS owner, min(p.repository_owner) AS display,
         lower(p.repository_full_name) AS repo, r.stars, ${COUNTS}
       FROM pull_requests p LEFT JOIN repository_stats r ON r.full_name = lower(p.repository_full_name) ${filter}
       GROUP BY p.student_id, lower(p.repository_owner), lower(p.repository_full_name), r.stars
       ORDER BY repo, p.student_id`, filter.params),
    // Up to three recent decided pull requests per student, for human review.
    db.query(
      `SELECT * FROM (
         SELECT p.student_id, p.repository_full_name, p.pr_number, p.title, p.status, row_number() OVER (
           PARTITION BY p.student_id ORDER BY p.created_at_github DESC, p.id DESC) AS nth
         FROM pull_requests p JOIN students s ON s.id = p.student_id ${filter}
           AND lower(p.repository_owner) NOT IN ('', 'unknown', lower(s.github_username))
           AND p.status IN ('MERGED', 'CLOSED_UNMERGED')
       ) recent WHERE nth <= 3 ORDER BY nth`, filter.params),
  ]);

  const owners = new Map<string, Owner>();
  const people = ids.map(id => {
    const profile = profiles.find(student => student.id === id)!;
    const person = {
      id, username: profile.github_username as string, name: profile.display_name || profile.github_username,
      synced_at: profile.last_synced_at as string | null,
      total: 0, merged: 0, open: 0, closed: 0, repositories: 0, owners: 0,
      external_merged: 0, external_closed: 0, missing_stars: 0,
    };
    const projects: Project[] = [];
    for (const row of groups.filter(group => group.student_id === id)) {
      person.total += row.total;
      person.merged += row.merged;
      person.open += row.open;
      person.closed += row.closed;
      person.repositories++;
      // Work in the student's own repositories is not an external contribution.
      if (['', 'unknown', person.username.toLowerCase()].includes(row.owner)) continue;
      person.external_merged += row.merged;
      person.external_closed += row.closed;
      let owner = owners.get(row.owner);
      if (!owner) {
        const programs = Object.hasOwn(PROGRAMS, row.owner) ? PROGRAMS[row.owner] : {};
        owner = { name: row.display, activity: {}, programs, program_years: programYears(programs) };
        owners.set(row.owner, owner);
      }
      if (!owner.activity[id]) person.owners++;
      const activity = owner.activity[id] ??= { total: 0, merged: 0, open: 0, closed: 0, credits: [] };
      activity.total += row.total;
      activity.merged += row.merged;
      activity.open += row.open;
      activity.closed += row.closed;
      if (row.merged) {
        projects.push({
          level: reachLevel(owner.program_years, row.stars), repo: row.repo, merged: row.merged, stars: row.stars, activity,
        });
        if (row.stars === null && owner.program_years < 5) person.missing_stars++;
      }
    }
    return {
      ...person,
      ...score(person.external_merged, person.external_closed, projects),
      merge_rate: person.total ? percentage(person.merged, person.total) : null,
      examples: samples.filter(sample => sample.student_id === id).map(sample => ({
        repo: sample.repository_full_name, number: sample.pr_number, title: sample.title,
        merged: sample.status === 'MERGED',
      })),
    };
  });

  const activityTotal = (owner: Owner) => Object.values(owner.activity).reduce((sum, { total }) => sum + total, 0);
  const visible = [...owners].sort(([a, left], [b, right]) =>
    Object.keys(right.activity).length - Object.keys(left.activity).length
    || activityTotal(right) - activityTotal(left) || (a < b ? -1 : 1)).slice(0, 60).map(([, owner]) => owner);
  return {
    answer: `Student comparison · ${window}`,
    comparison: { students: people, owners: visible, owner_count: owners.size },
    rows: people.map(person => ({
      student_id: person.id, label: `@${person.username}`, value: `${person.total} created · ${person.merged} merged`,
    })),
  };
}
