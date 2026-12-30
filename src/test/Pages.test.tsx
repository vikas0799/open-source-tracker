import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../components/App';
import { invalidateApiCache } from '../services/api';
import type { Hackathon, Job, Opportunities } from '../types/opportunities';
import { PAGES, pathOf } from '../views/pages';

const job = (title: string, kind: Job['kind']): Job => ({
  id: title, title, kind, company: 'Acme', url: 'https://himalayas.app/jobs/1', location: 'Remote, India', posted_at: '2026-12-29T00:00:00Z', source: 'Himalayas',
});
const hackathon = (title: string, location: string): Hackathon => ({
  id: title, title, location, organizer: 'Org', url: 'https://x.devpost.com/', dates: 'Jan 01 - 05, 2099', ends_on: '2099-01-05', open: true, prize: '', themes: [],
});

let opportunities: () => Response;
const lists: Opportunities = {
  jobs: [job('Software Intern', 'internship'), job('Junior Developer', 'fresher'), ...Array.from({ length: 30 }, (_, i) => job(`Data Intern ${i}`, 'internship'))],
  hackathons: [hackathon('Web Jam', 'Online'), hackathon('City Hack', 'Delhi')],
  contests: [{ id: 'c', title: 'Round 9', url: 'https://codeforces.com/contests/9', starts_at: '2099-01-01T14:35:00Z', minutes: 135, platform: 'Codeforces' }],
  missing: ['LeetCode'],
};

beforeEach(() => {
  opportunities = () => Response.json(lists);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/session') return Response.json({ access: 'signed-out' });
    if (url === '/api/opportunities') return opportunities();
    return Response.json([]);
  }));
});
afterEach(() => {
  cleanup();
  invalidateApiCache();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const link = (name: string) => screen.getByRole('link', { name });
const group = (name: string) => screen.getByRole('button', { name });

it('gives every page its own address, and follows the back button', async () => {
  render(<App />);
  for (const { id, label } of PAGES) expect(within(screen.getByRole('navigation')).getByRole('link', { name: label })).toHaveAttribute('href', pathOf(id));
  fireEvent.click(link('Hackathons'));
  expect(window.location.pathname).toBe('/hackathons');
  expect(screen.getByRole('heading', { level: 1, name: 'Hackathons' })).toBeInTheDocument();
  await waitFor(() => expect(document.title).toBe('Hackathons | GitTrack'));
  fireEvent.click(link('Mentor'));
  await act(async () => {
    window.history.back();
    await new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }));
  });
  expect(screen.getByRole('heading', { level: 1, name: 'Hackathons' })).toBeInTheDocument();
  expect(link('Hackathons')).toHaveAttribute('aria-current', 'page');
});

it('opens one menu at a time and closes it with Escape, outside clicks and a choice', () => {
  render(<App />);
  const [leaderboards, opportunities] = [group('Leaderboards'), group('Opportunities')];
  fireEvent.click(leaderboards);
  fireEvent.click(opportunities);
  expect(leaderboards).toHaveAttribute('aria-expanded', 'false');
  expect(opportunities).toHaveAttribute('aria-expanded', 'true');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(opportunities).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(opportunities);
  fireEvent.pointerDown(document.body);
  expect(opportunities).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(group('Menu'));
  fireEvent.click(link('Research'));
  expect(group('Menu')).toHaveAttribute('aria-expanded', 'false');
});

it('filters internships by type and text, and credits the site they come from', async () => {
  render(<App firstPage="internships" />);
  const row = (await screen.findByText('Software Intern')).closest('li')!;
  expect(within(row).getByRole('link', { name: 'Apply' })).toHaveAttribute('href', 'https://himalayas.app/jobs/1');
  expect(within(row).getByRole('link', { name: 'Himalayas' })).toHaveAttribute('href', 'https://himalayas.app');
  expect(screen.queryByText('Junior Developer')).toBeNull();
  expect(screen.queryByText('Data Intern 29')).toBeNull();
  fireEvent.click(group('Show more (6 left)'));
  expect(screen.getByText('Data Intern 29')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search jobs'), { target: { value: 'software' } });
  expect(screen.queryByText('Data Intern 1')).toBeNull();
  fireEvent.click(group('Fresher jobs'));
  fireEvent.change(screen.getByLabelText('Search jobs'), { target: { value: '' } });
  expect(screen.getByText('Junior Developer')).toBeInTheDocument();
});

it('separates online hackathons from the others', async () => {
  render(<App firstPage="hackathons" />);
  await screen.findByText('Web Jam');
  expect(screen.queryByText('City Hack')).toBeNull();
  fireEvent.click(group('In person'));
  expect(screen.getByText('City Hack')).toBeInTheDocument();
  expect(screen.queryByText('Web Jam')).toBeNull();
});

it('lists contests and says which site is missing', async () => {
  render(<App firstPage="contests" />);
  expect(await screen.findByText('Round 9')).toBeInTheDocument();
  expect(screen.getByText('2 h 15 min')).toBeInTheDocument();
  expect(screen.getByText('LeetCode did not answer, so its rounds are missing.')).toBeInTheDocument();
});

it('keeps the links to other sites when the live list fails, and recovers', async () => {
  opportunities = () => Response.json({ detail: 'Something went wrong.' }, { status: 500 });
  render(<App firstPage="internships" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('The live list could not be loaded.');
  expect(screen.getByRole('heading', { name: 'More places to look' })).toBeInTheDocument();
  opportunities = () => Response.json(lists);
  fireEvent.click(group('Try again'));
  expect(await screen.findByText('Software Intern')).toBeInTheDocument();
});

it('shows the mentor with a photo, and no company', () => {
  render(<App firstPage="mentor" />);
  expect(screen.getByRole('heading', { level: 1, name: 'Vikas Patel' })).toBeInTheDocument();
  expect(screen.getByAltText('Portrait of Vikas Patel')).toHaveAttribute('src', '/vikas-patel.jpg');
  expect(screen.getByRole('main')).not.toHaveTextContent(/bitwise|founder/i);
});
