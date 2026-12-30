import type { BeginnerIssue, IssueLanguage } from '@/types/issues';
import { config } from './config';
import { HttpError } from './http-error';

const SHOWN = 9;
const PROJECTS = 20;
/** One answer serves every visitor for this long, which leaves GitHub's search limit to the sync. */
const CACHE_SECONDS = 1800;

async function search<T>(kind: 'repositories' | 'issues', params: Record<string, string>): Promise<T[]> {
  const token = config.githubToken;
  const response = await fetch(`${config.githubApiUrl}/search/${kind}?${new URLSearchParams(params)}`, {
    headers: {
      accept: 'application/vnd.github+json', 'user-agent': 'CampusMerge',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    next: { revalidate: CACHE_SECONDS },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`GitHub search returned HTTP ${response.status}`);
  return (await response.json()).items;
}

/** Unassigned beginner issues from established projects, spread over as many projects as possible. */
export async function beginnerIssues(language: IssueLanguage): Promise<BeginnerIssue[]> {
  try {
    const projects = await search<{ full_name: string; stargazers_count: number }>('repositories', {
      q: `good-first-issues:>5 stars:>1000 archived:false language:"${language}"`, sort: 'updated', per_page: String(PROJECTS),
    });
    if (!projects.length) return [];
    const stars = new Map(projects.map(project => [project.full_name.toLowerCase(), project.stargazers_count]));
    const found = await search<{ html_url: string; title: string; repository_url: string; comments: number; updated_at: string }>('issues', {
      q: `is:issue is:open no:assignee label:"good first issue" (${projects.map(p => `repo:${p.full_name}`).join(' OR ')})`,
      sort: 'updated', per_page: '100', advanced_search: 'true',
    });

    const perProject = new Map<string, number>();
    return found
      .filter(issue => !/(?!\p{Script=Latin})\p{L}/u.test(issue.title)) // the page is in English
      .map(issue => {
        const repository = issue.repository_url.split('/').slice(-2).join('/');
        const turn = perProject.get(repository) ?? 0;
        perProject.set(repository, turn + 1);
        return {
          turn, url: issue.html_url, title: issue.title, repository, stars: stars.get(repository.toLowerCase()) ?? 0,
          comments: issue.comments, updated_at: issue.updated_at,
        };
      })
      .sort((a, b) => a.turn - b.turn) // every project's newest issue before any project's second
      .slice(0, SHOWN)
      .map(({ turn: _, ...issue }) => issue);
  } catch (error) {
    console.warn('Beginner issues unavailable:', error);
    throw new HttpError(503, 'GitHub is not answering right now. Try again in a minute.');
  }
}
