import { useMemo, useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { ClassMemberDialog } from '../components/ClassMemberDialog';
import { ClassTable, type Column } from '../components/ClassTable';
import { canEdit } from '../services/editing';
import type { ClassState } from '../services/useClassList';
import type { ClassList, ClassMember } from '../types/class';

const Out = ({ href, children }: { href: string; children: ReactNode }) =>
  <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

const codeforcesUrl = (name: string) => `https://codeforces.com/profile/${name}`;
const leetcodeUrl = (name: string) => `https://leetcode.com/u/${name}/`;

const account = (name: string | null, url: (name: string) => string, found: boolean | null) =>
  !name ? <span>No profile</span> : found === false ? <span className="missing">{name} not found</span> : <Out href={url(name)}>{name}</Out>;

const sum = (students: ClassMember[], value: (student: ClassMember) => number | null) =>
  students.reduce((total, student) => total + (value(student) ?? 0), 0);

const codeforcesPending = ({ codeforces, codeforces_found: found, codeforces_solved: solved }: ClassMember) =>
  Boolean(codeforces) && (found === null || (found && solved === null));
const leetcodePending = ({ leetcode, leetcode_found: found }: ClassMember) => Boolean(leetcode) && found === null;

const codeforcesColumns = (questions?: number): Column[] => [
  {
    id: 'rating', label: 'Rating', value: student => student.codeforces_rating,
    show: ({ codeforces_rating: rating, codeforces_title: title, codeforces_found: found }) =>
      rating ? <><strong>{rating}</strong><small>{title}</small></> : found ? <span className="quiet">Unrated</span> : '-',
  },
  { id: 'best', label: 'Best rating', value: student => student.codeforces_max_rating, show: student => student.codeforces_max_rating ?? '-', wide: true },
  { id: 'solved', label: 'Solved', outOf: questions, value: student => student.codeforces_solved },
];
const codeforcesRank = ({ codeforces_rating: rating, codeforces_solved: solved }: ClassMember) =>
  rating || solved ? [rating ?? -Infinity, solved ?? 0] : null;

const offered = (site: string, count?: number) => (count ? `${site} ${count.toLocaleString('en-US')}` : undefined);

export function CodeforcesPage({ state }: { state: ClassState }) {
  const questions = state.list?.questions.codeforces?.total;
  const columns = useMemo(() => codeforcesColumns(questions), [questions]);
  return (
    <ClassTable title="Codeforces" about="Ranked by contest rating. Students without a rating follow, by questions solved." state={state}
      columns={columns} rank={codeforcesRank} sortedBy="rating" pending={codeforcesPending}
      profile={student => account(student.codeforces, codeforcesUrl, student.codeforces_found)}
      totals={students => {
        const rated = students.filter(student => student.codeforces_rating);
        return [
          { label: 'Students', value: students.length }, { label: 'With a rating', value: rated.length },
          { label: 'Highest rating', value: rated.length ? String(Math.max(...rated.map(student => student.codeforces_rating!))) : '-' },
          { label: 'Total solved', value: sum(students, student => student.codeforces_solved), note: offered('Codeforces has', questions) },
        ];
      }} />
  );
}

const solved = ({ leetcode_easy: easy, leetcode_medium: medium, leetcode_hard: hard }: ClassMember) =>
  easy === null ? null : easy + (medium ?? 0) + (hard ?? 0);
/** LeetCode gives everyone without a place the same number just above five million. */
const worldRank = ({ leetcode_rank: rank }: ClassMember) => (rank && rank <= 5_000_000 ? rank : null);

const onLeetCode = (questions?: ClassList['questions']['leetcode']) =>
  questions ? questions.easy + questions.medium + questions.hard : undefined;

const leetcodeColumns = (questions?: ClassList['questions']['leetcode']): Column[] => [
  { id: 'easy', label: 'Easy', tone: 'easy', outOf: questions?.easy, value: student => student.leetcode_easy },
  { id: 'medium', label: 'Medium', tone: 'medium', outOf: questions?.medium, value: student => student.leetcode_medium },
  { id: 'hard', label: 'Hard', tone: 'hard', outOf: questions?.hard, value: student => student.leetcode_hard },
  {
    id: 'total', label: 'Total', outOf: onLeetCode(questions), value: solved, 
    show: student => solved(student) === null ? '-' : <strong>{solved(student)}</strong>,
  },
  { id: 'contest', label: 'Contest rating', value: student => student.leetcode_rating, show: student => student.leetcode_rating ?? '-', wide: true },
  { id: 'world', label: 'World rank', value: worldRank, order: 'asc', wide: true },
];
const leetcodeRank = (student: ClassMember) =>
  solved(student) ? [solved(student)!, student.leetcode_hard ?? 0, student.leetcode_medium ?? 0] : null;

export function LeetCodePage({ state }: { state: ClassState }) {
  const questions = state.list?.questions.leetcode;
  const columns = useMemo(() => leetcodeColumns(questions), [questions]);
  return (
    <ClassTable title="LeetCode" about="Ranked by questions solved. Hard ones, then medium ones, break ties." state={state}
      columns={columns} rank={leetcodeRank} sortedBy="total" pending={leetcodePending}
      profile={student => account(student.leetcode, leetcodeUrl, student.leetcode_found)}
      totals={students => [
        { label: 'Students', value: students.length },
        { label: 'Easy solved', tone: 'easy', value: sum(students, student => student.leetcode_easy), note: offered('LeetCode has', questions?.easy) },
        { label: 'Medium solved', tone: 'medium', value: sum(students, student => student.leetcode_medium), note: offered('LeetCode has', questions?.medium) },
        { label: 'Hard solved', tone: 'hard', value: sum(students, student => student.leetcode_hard), note: offered('LeetCode has', questions?.hard) },
        { label: 'Total solved', value: sum(students, solved), note: offered('LeetCode has', onLeetCode(questions)) },
      ]} />
  );
}

const onBoth = (student: ClassMember) =>
  solved(student) === null && student.codeforces_solved === null ? null : (solved(student) ?? 0) + (student.codeforces_solved ?? 0);
const codingRank = (student: ClassMember) =>
  onBoth(student) ? [onBoth(student)!, student.leetcode_hard ?? 0, student.leetcode_medium ?? 0] : null;

/** Questions solved on both platforms, with how many each platform has. */
export function CodingPage({ state }: { state: ClassState }) {
  const questions = state.list?.questions;
  const leetcode = onLeetCode(questions?.leetcode);
  const codeforces = questions?.codeforces?.total;
  const both = leetcode && codeforces ? leetcode + codeforces : undefined;
  const columns = useMemo((): Column[] => [
    { id: 'leetcode', label: 'LeetCode', outOf: leetcode, value: solved },
    { id: 'codeforces', label: 'Codeforces', outOf: codeforces, value: student => student.codeforces_solved },
    { id: 'total', label: 'Total', outOf: both, value: onBoth, show: student => <strong>{onBoth(student)?.toLocaleString('en-US') ?? '-'}</strong> },
  ], [leetcode, codeforces, both]);
  return (
    <ClassTable title="Coding dashboard" about="Ranked by questions solved on LeetCode and Codeforces together." state={state}
      columns={columns} rank={codingRank} sortedBy="total" pending={student => leetcodePending(student) || codeforcesPending(student)}
      totals={students => [
        { label: 'Students', value: students.length },
        { label: 'LeetCode solved', value: sum(students, solved), note: offered('LeetCode has', leetcode) },
        { label: 'Codeforces solved', value: sum(students, student => student.codeforces_solved), note: offered('Codeforces has', codeforces) },
        { label: 'Total solved', value: sum(students, onBoth), note: offered('Both have', both) },
      ]} />
  );
}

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
        columns={PORTFOLIOS} sortedBy="portfolio" onEdit={canEdit() ? setEditing : undefined}
        totals={students => [
          { label: 'Students', value: students.length }, { label: 'With a portfolio', value: students.filter(student => student.portfolio).length },
          { label: 'Without one', value: students.filter(student => !student.portfolio).length },
        ]}
        action={canEdit() && state.list && (
          <button className="primary-action class-add" onClick={() => setEditing('new')}><UserPlus aria-hidden /> Add student</button>
        )} />
      {editing && (
        <ClassMemberDialog student={editing === 'new' ? null : editing} students={state.list?.students ?? []}
          onClose={() => setEditing(null)} onSaved={state.reload} />
      )}
    </>
  );
}
