import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../components/App';
import { invalidateApiCache } from '../services/api';
import type { Session } from '../types/session';

vi.mock('../components/DashboardCharts', () => ({ ActivityChart: () => null, StatusChart: () => null }));

let session: Session;
let calls: string[];

beforeEach(() => {
  session = { access: 'signed-out' };
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, { method = 'GET', body }: RequestInit) => {
    const path = url.split('?')[0];
    calls.push(`${method} ${path}`);
    if (path === '/api/session') {
      if (method === 'POST') {
        if (JSON.parse(body as string).password !== 'river-stone-2026') {
          return Response.json({ detail: 'That password is not correct.' }, { status: 401 });
        }
        session = { access: 'signed-in' };
      }
      if (method === 'DELETE') session = { access: 'signed-out' };
      return Response.json(session);
    }
    if (path === '/api/issues') return Response.json([]);
    if (path === '/api/dashboard/summary') return Response.json({ total_students: 1024, total_prs: 9, merged_prs: 1, open_prs: 0, closed_unmerged_prs: 0 });
    if (session.access !== 'signed-in') return Response.json({ detail: 'Sign in to continue.' }, { status: 401 });
    if (path === '/api/dashboard/activity') return Response.json({ timeline: [], top_repositories: [] });
    if (path === '/api/students') return Response.json({ items: [], total: 0, page: 1, limit: 20, pages: 0 });
    if (path === '/api/sync-status') return Response.json({ queue: { pending: 0, running: 0, failed: 0 } });
    return Response.json([]);
  }));
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  invalidateApiCache();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole('button', { name });
const link = (name: string) => screen.getByRole('link', { name });
const assistant = () => screen.queryByRole('button', { name: 'Open CampusMerge assistant' });
async function enter(password: string) {
  fireEvent.change(await screen.findByLabelText('Password'), { target: { value: password } });
  fireEvent.click(button('Sign in'));
}

it('shows visitors the Home page, and nothing about students', async () => {
  render(<App />);
  await screen.findByText('1,024');
  expect(screen.queryByRole('button', { name: /See class progress/ })).toBeNull();
  expect(assistant()).toBeNull();
  for (const page of ['Overview', 'Students', 'Coding dashboard', 'Codeforces', 'LeetCode', 'Portfolios']) {
    fireEvent.click(link(page));
    expect(await screen.findByRole('heading', { name: 'Teacher sign-in' })).toBeInTheDocument();
  }
  expect(new Set(calls)).toEqual(new Set(['GET /api/session', 'GET /api/issues', 'GET /api/dashboard/summary']));
});

it('opens the page the teacher asked for, and closes it again on sign-out', async () => {
  render(<App />);
  fireEvent.click(link('Overview'));
  await enter('a wrong password');
  expect(await screen.findByRole('alert')).toHaveTextContent('That password is not correct.');
  await enter('river-stone-2026');
  await waitFor(() => expect(calls).toContain('GET /api/dashboard/leaderboard'));
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(assistant()).toBeInTheDocument();
  fireEvent.click(button('Sign out'));
  expect(await screen.findByLabelText('Password')).toHaveValue('');
  expect(assistant()).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
});

it('asks for the password again when the sign-in has expired', async () => {
  session = { access: 'signed-in' };
  render(<App />);
  await screen.findByRole('button', { name: 'Sign out' });
  session = { access: 'signed-out' };
  fireEvent.click(link('Students'));
  expect(await screen.findByLabelText('Password')).toBeInTheDocument();
});

it('says what to fix when no password is set up', async () => {
  session = { access: 'locked', detail: 'TEACHER_PASSWORD is not set.' };
  render(<App />);
  fireEvent.click(link('Students'));
  expect(await screen.findByText('TEACHER_PASSWORD is not set.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Password')).toBeNull();
});

it('offers a retry when the server cannot be reached', async () => {
  const working = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
  render(<App />);
  fireEvent.click(link('Students'));
  const retry = await screen.findByText('Could not connect. Check your internet connection.');
  vi.mocked(fetch).mockImplementation(working);
  fireEvent.click(retry.parentElement!.querySelector('button')!);
  expect(await screen.findByLabelText('Password')).toBeInTheDocument();
});
