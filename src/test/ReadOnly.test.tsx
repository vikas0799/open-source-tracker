import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../components/App';
import { invalidateApiCache } from '../services/api';
import type { Published } from '../types/publish';

vi.mock('../components/DashboardCharts', () => ({ ActivityChart: () => null, StatusChart: () => null }));

const student = { id: 1, github_username: 'asha', display_name: 'Asha', profile_url: 'https://github.com/asha', total_prs: 4, merged_prs: 2, open_prs: 1, closed_unmerged_prs: 1, merge_percentage: 50, prs_today: 0 };
const member = { id: 7, batch: 2025, name: 'Bela', campus: 'RGIB', github: 'bela', portfolio: null, codeforces: null, leetcode: null };
const nothing = { added: 0, changed: 0, removed: [] };

let plan: Published;
let calls: string[];
let refused: string | null;

beforeEach(() => {
  plan = { class: nothing, students: nothing };
  calls = [];
  refused = null;
  vi.stubGlobal('fetch', vi.fn(async (url: string, { method = 'GET' }: RequestInit) => {
    calls.push(`${method} ${url}`);
    const path = url.split('?')[0];
    if (path === '/api/publish') return refused ? Response.json({ detail: refused }, { status: 502 }) : Response.json(plan);
    if (path === '/api/class') return Response.json({ students: [member], waiting: 0, updated_at: null, questions: { leetcode: null, codeforces: null } });
    if (path === '/api/students') return Response.json({ items: [student], total: 1, page: 1, limit: 50, pages: 1 });
    if (path === '/api/students/1/statistics') return Response.json({ ...student, repositories: [], organizations: [], daily_timeline: [], sync_info: {} });
    if (path === '/api/pull-requests') return Response.json({ items: [], total: 0, page: 1, limit: 50, total_pages: 0 });
    if (path === '/api/dashboard/summary') return Response.json({ total_students: 1, total_prs: 4, merged_prs: 2, open_prs: 1, closed_unmerged_prs: 1 });
    if (path === '/api/dashboard/activity') return Response.json({ timeline: [], top_repositories: [] });
    if (path === '/api/sync-status') return Response.json({ queue: { pending: 0, running: 0, failed: 0 } });
    return Response.json([]);
  }));
});
afterEach(() => {
  cleanup();
  invalidateApiCache();
  window.history.replaceState(null, '', '/');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const buttons = () => screen.getAllByRole('button').map(button => button.getAttribute('aria-label') ?? button.textContent!.trim());
const EDITING = /^(add student|edit |delete |sync |send to live)/i;

it('shows visitors every page, without a way to change anything', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /See class progress/ }));
  expect(window.location.pathname).toBe('/overview');
  expect(screen.getByRole('button', { name: 'Open CampusMerge assistant' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Portfolios' }));
  expect(await screen.findByText('Bela')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Name or username')).toBeInTheDocument();
  expect(buttons().filter(name => EDITING.test(name))).toEqual([]);
  fireEvent.click(screen.getByRole('link', { name: 'Students' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Asha' }));
  expect(await screen.findByRole('button', { name: 'Back to Students Directory' })).toBeInTheDocument();
  expect(buttons().filter(name => EDITING.test(name))).toEqual([]);
  expect(calls.filter(call => !call.startsWith('GET '))).toEqual([]);
});

it('offers editing on the teacher’s computer', async () => {
  render(<App firstPage="students" />);
  await screen.findByText('@asha');
  expect(buttons().filter(name => EDITING.test(name))).toEqual(['Send to live site', 'Add Student', 'Sync asha', 'Delete asha permanently']);
  fireEvent.click(screen.getByRole('link', { name: 'Portfolios' }));
  expect(await screen.findByRole('button', { name: 'Edit Bela' })).toBeInTheDocument();
});

const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send to live site' }));

it('says what will change on the live site before sending anything', async () => {
  plan = { class: { added: 2, changed: 1, removed: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }, students: nothing };
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<App firstPage="resources" />);
  send();
  await waitFor(() => expect(confirm).toHaveBeenCalled());
  expect(confirm.mock.calls[0][0]).toContain('Leaderboards: 2 added, 1 changed, 7 removed (A, B, C, D, E and 2 more).\nPull requests: no changes.');
  await screen.findByRole('button', { name: 'Send to live site' });
  expect(calls.filter(call => call.startsWith('POST'))).toEqual(['POST /api/publish?preview=true']);
  confirm.mockReturnValue(true);
  send();
  expect(await screen.findByText(/^The live site has your lists\./)).toBeInTheDocument();
  expect(calls.at(-1)).toBe('POST /api/publish?preview=false');
});

it('explains why the lists were not sent', async () => {
  refused = 'The live site did not answer.';
  render(<App firstPage="resources" />);
  send();
  expect(await screen.findByRole('alert')).toHaveTextContent('The live site did not answer.');
  expect(calls.filter(call => call.startsWith('POST'))).toHaveLength(1);
});
