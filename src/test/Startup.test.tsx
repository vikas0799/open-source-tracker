import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../components/App';
import { invalidateApiCache, SLOW_START_MESSAGE } from '../services/api';

vi.mock('../components/DashboardCharts', () => ({
  ActivityChart: () => null,
  StatusChart: () => null,
}));

afterEach(() => {
  cleanup();
  invalidateApiCache();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function respond(url: string) {
  if (url.includes('session')) return Response.json({ access: 'open' });
  if (url.includes('summary')) return Response.json({ total_students: 1024, merged_prs: 0, open_prs: 0, closed_unmerged_prs: 0 });
  if (url.includes('activity')) return Response.json({ timeline: [], top_repositories: [] });
  return Response.json([]);
}

const openOverview = () => fireEvent.click(screen.getByRole('button', { name: 'Overview' }));

it('opens the dashboard directly when no password is set up', async () => {
  const fetcher = vi.fn(async (url: string, _options: RequestInit) => respond(url));
  vi.stubGlobal('fetch', fetcher);
  render(<React.StrictMode><App /></React.StrictMode>);
  openOverview();
  expect(await screen.findByText('1024')).toBeInTheDocument();
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  expect(screen.getByText('Students').closest('button')).toBeEnabled();
  // Home and Overview share the totals request. Overview adds two, Home the issue list, and the app the session.
  expect(fetcher).toHaveBeenCalledTimes(5);
  for (const [url, options] of fetcher.mock.calls) {
    expect(url).toMatch(/\/api\/(dashboard\/|issues\?|session$)/);
    expect((options.headers as Headers).has('Authorization')).toBe(false);
  }
});

it('explains a slow start, then offers a retry that recovers', async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn((url: string, options: RequestInit) => new Promise<Response>((resolve, reject) => {
    if (url.includes('session')) resolve(respond(url));
    options.signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')));
  }));
  vi.stubGlobal('fetch', fetcher);
  render(<App />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  openOverview();
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(screen.getByText(SLOW_START_MESSAGE)).toBeInTheDocument();
  // A sleeping database takes a while to answer and must not be reported as a failure.
  await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
  expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load');
  expect(screen.queryByText(SLOW_START_MESSAGE)).toBeNull();
  fetcher.mockImplementation(async (url: string) => respond(url));
  await act(async () => { fireEvent.click(screen.getByText('Retry')); });
  expect(screen.getByText('1024')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});
