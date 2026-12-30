import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invalidateApiCache } from '../services/api';
import type { SyncJobs } from '../services/useSyncJobs';
import { StudentsPage } from '../views/StudentsPage';

afterEach(() => {
  cleanup();
  invalidateApiCache();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows new numbers while syncs finish, then stops asking', async () => {
  vi.useFakeTimers();
  let left = 2;
  const student = () => ({ id: 1, github_username: 'asha', display_name: 'Asha', total_prs: 40 - left, merged_prs: 0, open_prs: 0, closed_unmerged_prs: 0, merge_percentage: 0, prs_today: 0 });
  const fetcher = vi.fn(async (url: string) => Response.json(url.includes('sync-status')
    ? { queue: { pending: left, running: 0, failed: 0 } } : { items: [student()], total: 1, page: 1, limit: 50, pages: 1 }));
  vi.stubGlobal('fetch', fetcher);
  render(<StudentsPage active sync={{ revision: 0, busy: () => false } as unknown as SyncJobs} onSelectStudent={() => undefined} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByRole('status')).toHaveTextContent('Reading GitHub, 2 left.');
  expect(screen.getByText('38')).toBeInTheDocument();
  left = 0;
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(screen.getByText('40')).toBeInTheDocument();
  expect(screen.queryByText(/Reading GitHub/)).toBeNull();
  const calls = fetcher.mock.calls.length;
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(fetcher).toHaveBeenCalledTimes(calls);
});
