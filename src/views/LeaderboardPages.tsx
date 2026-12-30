import { useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { ClassMemberDialog } from '../components/ClassMemberDialog';
import { ClassTable, type Column } from '../components/ClassTable';
import type { ClassState } from '../services/useClassList';
import type { ClassMember } from '../types/class';

const Out = ({ href, children }: { href: string; children: ReactNode }) =>
  <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

const codeforcesUrl = (name: string) => `https://codeforces.com/profile/${name}`;
const leetcodeUrl = (name: string) => `https://leetcode.com/u/${name}/`;

const account = (name: string | null, url: (name: string) => string, found: boolean | null) =>
  !name ? <span>No profile</span> : found === false ? <span className="missing">{name} not found</span> : <Out href={url(name)}>{name}</Out>;

const sum = (students: ClassMember[], value: (student: ClassMember) => number | null) =>
  students.reduce((total, student) => total + (value(student) ?? 0), 0);

const CODEFORCES: Column[] = [
  {
    id: 'rating', label: 'Rating', value: student => student.codeforces_rating,
    show: ({ codeforces_rating: rating, codeforces_title: title, codeforces_found: found }) =>
      rating ? <><strong>{rating}</strong><small>{title}</small></> : found ? <span className="quiet">Unrated</span> : '-',
  },
  { id: 'best', label: 'Best rating', value: student => student.codeforces_max_rating, show: student => student.codeforces_max_rating ?? '-', wide: true },
  { id: 'solved', label: 'Solved', value: student => student.codeforces_solved },
];
const codeforcesRank = ({ codeforces_rating: rating, codeforces_solved: solved }: ClassMember) =>
  rating || solved ? [rating ?? -Infinity, solved ?? 0] : null;

export const CodeforcesPage = ({ state }: { state: ClassState }) => (
  <ClassTable title="Codeforces" about="Ranked by contest rating. Students without a rating follow, by problems solved." state={state}
    columns={CODEFORCES} rank={codeforcesRank} sortedBy="rating"
    pending={({ codeforces, codeforces_found: found, codeforces_solved: solved }) => Boolean(codeforces) && (found === null || (found && solved === null))}
    profile={student => account(student.codeforces, codeforcesUrl, student.codeforces_found)}
    totals={students => {
      const rated = students.filter(student => student.codeforces_rating);
      return [
        ['Students', students.length], ['With a rating', rated.length],
        ['Highest rating', rated.length ? String(Math.max(...rated.map(student => student.codeforces_rating!))) : '-'],
        ['Problems solved', sum(students, student => student.codeforces_solved)],
      ];
    }} />
);

const solved = ({ leetcode_easy: easy, leetcode_medium: medium, leetcode_hard: hard }: ClassMember) =>
  easy === null ? null : easy + (medium ?? 0) + (hard ?? 0);
/** LeetCode gives everyone without a place the same number just above five million. */
const worldRank = ({ leetcode_rank: rank }: ClassMember) => (rank && rank <= 5_000_000 ? rank : null);

const LEETCODE: Column[] = [
  { id: 'easy', label: 'Easy', value: student => student.leetcode_easy },
  { id: 'medium', label: 'Medium', value: student => student.leetcode_medium },
  { id: 'hard', label: 'Hard', value: student => student.leetcode_hard },
  { id: 'total', label: 'Total', value: solved, show: student => solved(student) === null ? '-' : <strong>{solved(student)}</strong> },
  { id: 'contest', label: 'Contest rating', value: student => student.leetcode_rating, show: student => student.leetcode_rating ?? '-', wide: true },
  { id: 'world', label: 'World rank', value: worldRank, order: 'asc', wide: true },
];
const leetcodeRank = (student: ClassMember) =>
  solved(student) ? [solved(student)!, student.leetcode_hard ?? 0, student.leetcode_medium ?? 0] : null;

export const LeetCodePage = ({ state }: { state: ClassState }) => (
  <ClassTable title="LeetCode" about="Ranked by problems solved. Hard problems, then medium ones, break ties." state={state}
    columns={LEETCODE} rank={leetcodeRank} sortedBy="total"
    pending={({ leetcode, leetcode_found: found }) => Boolean(leetcode) && found === null}
    profile={student => account(student.leetcode, leetcodeUrl, student.leetcode_found)}
    totals={students => [
      ['Students', students.length], ['Easy', sum(students, student => student.leetcode_easy)],
      ['Medium', sum(students, student => student.leetcode_medium)], ['Hard', sum(students, student => student.leetcode_hard)],
      ['Total solved', sum(students, solved)],
    ]} />
);

const site = (url: string) => new URL(url).hostname.replace(/^www\./, '');
const profileColumn = (id: 'github' | 'codeforces' | 'leetcode', label: string, url: (name: string) => string): Column => ({
  id, label, order: 'asc', wide: true, text: true, value: student => student[id],
  show: student => student[id] ? <Out href={url(student[id]!)}>{student[id]}</Out> : '-',
});

const PORTFOLIOS: Column[] = [
  {
    id: 'portfolio', label: 'Portfolio', order: 'asc', text: true, value: student => student.portfolio,
    show: ({ portfolio }) => portfolio ? <Out href={portfolio}>{site(portfolio)}</Out> : '-',
  },
  profileColumn('github', 'GitHub', name => `https://github.com/${name}`),
  profileColumn('codeforces', 'Codeforces', codeforcesUrl),
  profileColumn('leetcode', 'LeetCode', leetcodeUrl),
];

export function PortfoliosPage({ state }: { state: ClassState }) {
  const [editing, setEditing] = useState<ClassMember | 'new' | null>(null);
  return (
    <>
      <ClassTable title="Portfolios" about="Portfolio sites and coding profiles. A dash means the student has not shared one." state={state}
        columns={PORTFOLIOS} sortedBy="portfolio" onEdit={setEditing}
        totals={students => [
          ['Students', students.length], ['With a portfolio', students.filter(student => student.portfolio).length],
          ['Without one', students.filter(student => !student.portfolio).length],
        ]}
        action={state.list && (
          <button className="primary-action class-add" onClick={() => setEditing('new')}><UserPlus aria-hidden /> Add student</button>
        )} />
      {editing && (
        <ClassMemberDialog student={editing === 'new' ? null : editing} students={state.list?.students ?? []}
          onClose={() => setEditing(null)} onSaved={state.reload} />
      )}
    </>
  );
}
