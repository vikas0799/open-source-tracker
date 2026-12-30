/** One student on the leaderboards. Results are null until the first check, or when there is no profile. */
export interface ClassMember {
  id: number;
  /** Year of admission. */
  batch: number;
  /** Left out for visitors. */
  uid?: string;
  name: string;
  campus: string | null;
  github: string | null;
  portfolio: string | null;
  codeforces: string | null;
  /** False when Codeforces has no such user. */
  codeforces_found: boolean | null;
  codeforces_rating: number | null;
  codeforces_max_rating: number | null;
  codeforces_title: string | null;
  codeforces_solved: number | null;
  leetcode: string | null;
  leetcode_found: boolean | null;
  leetcode_easy: number | null;
  leetcode_medium: number | null;
  leetcode_hard: number | null;
  leetcode_rating: number | null;
  leetcode_rank: number | null;
}

export interface ClassList {
  students: ClassMember[];
  /** Results still to be read for the first time. */
  waiting: number;
  updated_at: string | null;
  /** How many questions each site offers. Null until they were counted. */
  questions: { leetcode: { easy: number; medium: number; hard: number } | null; codeforces: { total: number } | null };
}

export type ClassEntry = Pick<ClassMember, 'batch' | 'name' | 'campus' | 'github' | 'codeforces' | 'leetcode' | 'portfolio'> & { uid: string };
