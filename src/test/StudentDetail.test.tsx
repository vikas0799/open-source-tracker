import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StudentDetailPage } from '../views/StudentDetailPage';
import { invalidateApiCache } from '../services/api';
import type { SyncJobs } from '../services/useSyncJobs';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  invalidateApiCache();
});

it('shows a dash instead of zero while code counts are unknown', async () => {
  const pr = { status: 'MERGED', repository_full_name: 'org/repo', html_url: 'https://github.com/org/repo/pull/1',
    created_at_github: '2026-12-28T12:00:00Z', merged_at: null, closed_at: null, merged_by: null };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.includes('/pull-requests') ? {
    items: [
      { ...pr, id: 1, pr_number: 1, title: 'Counted', base_branch: 'main', commits: 1, additions: 42, deletions: 0 },
      { ...pr, id: 2, pr_number: 2, title: 'Unknown', base_branch: null, commits: 0, additions: 0, deletions: 0 },
    ], total: 2, page: 1, limit: 50, total_pages: 1,
  } : { github_username: 'stu', repositories: [], organizations: [] })));
  const sync = { busy: () => false, revision: 0 } as unknown as SyncJobs;
  render(<StudentDetailPage studentId={1} onBack={vi.fn()} sync={sync} />);
  const counted = within((await screen.findByText('Counted')).closest('tr')!);
  expect(counted.getByText('+42')).toBeInTheDocument();
  expect(counted.getByText(/1 commit$/)).toBeInTheDocument();
  const unknown = within(screen.getByText('Unknown').closest('tr')!);
  expect(unknown.queryByText('+0')).toBeNull();
  expect(unknown.queryByText(/commit/)).toBeNull();
  expect(unknown.getByTitle('Not available from GitHub yet')).toHaveTextContent('—');
});
