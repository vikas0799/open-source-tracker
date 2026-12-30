import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSyncJobs } from '../services/useSyncJobs';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows why a sync could not start, without internal error text', async () => {
  const detail = 'Student not found.';
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ detail }, { status: 404 }))
    .mockRejectedValueOnce(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', fetcher);
  const { result } = renderHook(() => useSyncJobs());
  await act(async () => { await result.current.start(3); });
  expect(result.current.notice).toEqual({ text: detail, error: true });
  await act(async () => { await result.current.start(3); });
  expect(result.current.notice).toEqual({ text: 'Could not sync this student. Please try again.', error: true });
});

it('shows a queued credential error and keeps the last successful view', async () => {
  vi.useFakeTimers();
  const detail = 'GitHub rejected the sync token.';
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ job_id: 4, status: 'QUEUED' }))
    .mockResolvedValueOnce(Response.json({ id: 4, student_id: 3, status: 'failed', detail }));
  vi.stubGlobal('fetch', fetcher);
  const { result } = renderHook(() => useSyncJobs());
  await act(async () => { await result.current.start(3); });
  expect(result.current.busy(3)).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(result.current.busy(3)).toBe(false);
  expect(result.current.notice).toEqual({ text: detail, error: true });
  expect(result.current.revision).toBe(0);
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
});
