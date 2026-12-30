import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../components/App';
import { yearOf } from '../components/ClassTable';
import { invalidateApiCache } from '../services/api';
import type { ClassMember } from '../types/class';

const student = (id: number, name: string, changes: Partial<ClassMember> = {}): ClassMember => ({
  id, uid: String(100 + id), name, batch: 2025, campus: 'HI-Tech', github: null, portfolio: null,
  codeforces: null, codeforces_found: null, codeforces_rating: null, codeforces_max_rating: null, codeforces_title: null, codeforces_solved: null,
  leetcode: null, leetcode_found: null, leetcode_easy: null, leetcode_medium: null, leetcode_hard: null, leetcode_rating: null, leetcode_rank: null, ...changes,
});
const codeforces = (rating: number | null, solved: number) =>
  ({ codeforces: 'cf', codeforces_found: true, codeforces_rating: rating, codeforces_solved: solved, codeforces_title: rating ? 'pupil' : null });
const leetcode = (easy: number, medium: number, hard: number, rank = 9) =>
  ({ leetcode: 'lc', leetcode_found: true, leetcode_easy: easy, leetcode_medium: medium, leetcode_hard: hard, leetcode_rank: rank });

let students: ClassMember[];
let sent: { method: string; path: string; body: unknown }[];

beforeEach(() => {
  students = [
    student(1, 'Asha', { ...codeforces(1200, 50), ...leetcode(10, 5, 0), portfolio: 'https://www.asha.dev/' }),
    student(2, 'Bela', { ...codeforces(null, 90), ...leetcode(5, 5, 5, 5_000_001), campus: 'RGIB' }),
    student(3, 'Chitra', { ...codeforces(1200, 50), ...leetcode(100, 0, 0) }),
    student(4, 'Deep', { ...codeforces(1500, 3), leetcode: 'gone', leetcode_found: false }),
    student(5, 'Esha'),
    student(6, 'Farah', { batch: 2026, ...codeforces(900, 9) }),
  ];
  sent = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, { method = 'GET', body }: RequestInit) => {
    const path = url.split('?')[0];
    if (method !== 'GET') sent.push({ method, path, body: body && JSON.parse(body as string) });
    if (path === '/api/session') return Response.json({ access: 'open' });
    if (path === '/api/class') return Response.json(method === 'GET' ? { students, waiting: 0, updated_at: '2026-12-30T09:30:00Z', questions: { leetcode: { easy: 983, medium: 2168, hard: 1006 }, codeforces: { total: 11652 } } } : { saved: 1 });
    return Response.json([]);
  }));
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  cleanup();
  invalidateApiCache();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const rows = () => screen.getAllByRole('row').slice(1).map(row => [...row.children].map(cell => cell.firstChild?.textContent ?? ''));
const names = () => screen.getAllByRole('rowheader').map(cell => cell.firstChild!.textContent);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

it('ranks Codeforces by rating, then by solved problems, and shares a place on a tie', async () => {
  render(<App firstPage="codeforces" />);
  await screen.findByText('Asha');
  expect(rows().map(([place, name]) => [place, name])).toEqual([['1', 'Deep'], ['2', 'Asha'], ['2', 'Chitra'], ['4', 'Bela'], ['-', 'Esha']]);
  click(/Solved/);
  expect(names()).toEqual(['Bela', 'Asha', 'Chitra', 'Deep', 'Esha']);
  // Sorting never changes a place, and students without a result stay at the end.
  expect(rows()[0][0]).toBe('4');
  click(/Solved/);
  expect(names()).toEqual(['Deep', 'Asha', 'Chitra', 'Bela', 'Esha']);
});

it('ranks LeetCode by total, and marks unknown profiles', async () => {
  render(<App firstPage="leetcode" />);
  await screen.findByText('Asha');
  expect(rows().map(([place, name]) => [place, name])).toEqual([['1', 'Chitra'], ['2', 'Bela'], ['3', 'Asha'], ['-', 'Deep'], ['-', 'Esha']]);
  expect(screen.getByText('gone not found')).toBeInTheDocument();
  expect(screen.getByText('Total solved').nextSibling).toHaveTextContent('130');
  expect(screen.queryByText('5,000,001')).toBeNull();
});

it('adds up both platforms and shows how many questions each one has', async () => {
  render(<App firstPage="coding" />);
  await screen.findByText('Asha');
  // Chitra 100 + 50, Bela 15 + 90, Asha 15 + 50, Deep 3 on Codeforces only.
  expect(rows().map(row => [row[0], row[1], row.at(-1)])).toEqual([['1', 'Chitra', '150'], ['2', 'Bela', '105'], ['3', 'Asha', '65'], ['4', 'Deep', '3'], ['-', 'Esha', '-']]);
  expect(screen.getByRole('columnheader', { name: /LeetCode/ })).toHaveTextContent('of 4,157');
  expect(screen.getByRole('columnheader', { name: /Codeforces/ })).toHaveTextContent('of 11,652');
  expect(screen.getByRole('columnheader', { name: /Total/ })).toHaveTextContent('of 15,809');
  click(/^Codeforces/);
  expect(names()).toEqual(['Bela', 'Chitra', 'Asha', 'Deep', 'Esha']);
});

it('sorts by any column, and marks which one is used', async () => {
  render(<App firstPage="leetcode" />);
  await screen.findByText('Asha');
  const sorted = () => screen.getAllByRole('columnheader').filter(cell => cell.hasAttribute('aria-sort')).map(cell => [cell.querySelector('button')!.textContent, cell.getAttribute('aria-sort')]);
  expect(sorted()).toEqual([['Total↓', 'descending']]);
  click(/^College/);
  expect(sorted()).toEqual([['College↑', 'ascending']]);
  expect(names().at(-1)).toBe('Bela');
  click(/^Hard/);
  expect(names()[0]).toBe('Bela');
  click(/^Student/);
  expect(names()).toEqual(['Asha', 'Bela', 'Chitra', 'Deep', 'Esha']);
});

it('keeps the year and college while moving between leaderboards', async () => {
  render(<App firstPage="codeforces" />);
  await screen.findByText('Asha');
  fireEvent.change(screen.getByLabelText('College'), { target: { value: 'RGIB' } });
  expect(rows()[0].slice(0, 2)).toEqual(['1', 'Bela']);
  fireEvent.click(screen.getByRole('link', { name: 'LeetCode' }));
  expect(window.location.pathname).toBe('/leetcode');
  expect(names()).toEqual(['Bela']);
  click(/2026 batch/);
  expect(names()).toEqual(['Farah']);
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'zz' } });
  expect(screen.getByText('No student matches “zz”.')).toBeInTheDocument();
});

it('shows a dash without a portfolio, and saves an added one', async () => {
  render(<App firstPage="portfolios" />);
  expect(await screen.findByRole('link', { name: 'asha.dev' })).toHaveAttribute('href', 'https://www.asha.dev/');
  expect(rows().map(row => row[2])).toEqual(['asha.dev', '-', '-', '-', '-']);
  click('Edit Bela');
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Portfolio'), { target: { value: 'https://bela.dev' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent[0]).toMatchObject({ method: 'POST', path: '/api/class', body: { students: [{ batch: 2025, uid: '102', name: 'Bela', campus: 'RGIB', portfolio: 'https://bela.dev' }] } });
});

it('does not overwrite another student when adding one', async () => {
  render(<App firstPage="portfolios" />);
  await screen.findByText('Asha');
  click('Add student');
  const dialog = within(screen.getByRole('dialog'));
  for (const [label, value] of [['Batch', '2025'], ['UID', '101'], ['Name', 'Gita']]) fireEvent.change(dialog.getByLabelText(label), { target: { value } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('Asha already has UID 101 in this batch.');
  expect(sent).toEqual([]);
});

it.each([
  [2025, '2026-12-30', '2nd year'], [2026, '2026-12-30', '1st year'], [2025, '2027-06-30', '2nd year'], [2025, '2027-07-01', '3rd year'], [2020, '2026-12-30', '2020 batch'],
])('calls the %s batch on %s "%s"', (batch, day, name) => expect(yearOf(batch, new Date(`${day}T12:00:00`))).toBe(name));
