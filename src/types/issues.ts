export const ISSUE_LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Java', 'Go', 'Rust', 'C++', 'PHP'] as const;
export type IssueLanguage = typeof ISSUE_LANGUAGES[number];

export interface BeginnerIssue {
  url: string;
  title: string;
  repository: string;
  stars: number;
  comments: number;
  updated_at: string;
}
