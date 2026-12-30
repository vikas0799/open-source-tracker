export interface PageInfo {
  /** Also the address: `codeforces` opens at /codeforces. */
  id: string;
  label: string;
  about?: string;
  /** Needs the teacher's sign-in. */
  teacher?: boolean;
}

/** The navigation bar. An entry with `pages` opens a menu. */
export const NAVIGATION = [
  { id: 'home', label: 'Home' },
  {
    label: 'Pull requests',
    pages: [
      { id: 'overview', label: 'Overview', about: 'Totals, charts and rankings', teacher: true },
      { id: 'students', label: 'Students', about: 'Pull requests of each student', teacher: true },
    ],
  },
  {
    label: 'Leaderboards',
    pages: [
      { id: 'coding', label: 'Coding dashboard', about: 'Questions solved on both platforms', teacher: true },
      { id: 'codeforces', label: 'Codeforces', about: 'Contest rating and solved problems', teacher: true },
      { id: 'leetcode', label: 'LeetCode', about: 'Easy, medium and hard problems solved', teacher: true },
      { id: 'portfolios', label: 'Portfolios', about: 'Portfolio sites and coding profiles', teacher: true },
    ],
  },
  {
    label: 'Opportunities',
    pages: [
      { id: 'internships', label: 'Internships', about: 'Internships and fresher jobs open to India' },
      { id: 'hackathons', label: 'Hackathons', about: 'Open and upcoming hackathons' },
      { id: 'contests', label: 'Contests', about: 'Next Codeforces and LeetCode rounds' },
      { id: 'programs', label: 'Programs', about: 'GSoC, LFX, Outreachy and more, with dates' },
      { id: 'research', label: 'Research', about: 'Summer research in India and abroad' },
    ],
  },
  { id: 'resources', label: 'Resources' },
] satisfies (PageInfo | { label: string; pages: PageInfo[] })[];

export const PAGES: PageInfo[] = NAVIGATION.flatMap((entry): PageInfo[] => 'pages' in entry ? entry.pages! : [entry as PageInfo]);

export const pathOf = (id: string) => (id === 'home' ? '/' : `/${id}`);
export const pageAt = (path: string) => PAGES.find(page => page.id === path.split('/')[1])?.id ?? 'home';
export const titleOf = (id: string) =>
  id === 'home' ? 'CampusMerge: first pull requests and student progress' : `${PAGES.find(page => page.id === id)?.label} | CampusMerge`;
