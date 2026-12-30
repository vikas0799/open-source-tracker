import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invalidateApiCache } from '../services/api';
import { HomePage } from '../views/HomePage';

const issue = {
  url: 'https://github.com/acme/app/issues/7', title: 'Explain the retry option', repository: 'acme/app', stars: 12_400,
  comments: 2, updated_at: '2026-12-29T10:00:00Z',
};
let respond: (url: string) => Response;

beforeEach(() => {
  respond = url => Response.json(url.includes('/issues') ? [issue] : { total_students: 12, total_prs: 340, merged_prs: 210 });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => respond(url)));
});
afterEach(() => {
  cleanup();
  invalidateApiCache();
  vi.unstubAllGlobals();
});

const open = () => render(<HomePage active revision={0} onShowProgress={() => undefined} />);
const type = (command: string) => {
  fireEvent.change(screen.getByLabelText('Command'), { target: { value: command } });
  fireEvent.click(screen.getByRole('button', { name: 'Run' }));
};

it('takes a visitor through a whole contribution with their own branch and message', () => {
  open();
  const original = () => within(screen.getByRole('region', { name: 'Original project' }));
  fireEvent.click(screen.getByRole('button', { name: 'Fork the project' }));
  type('git clone https://github.com/you/project');
  type('git remote add upstream https://github.com/original/project.git');
  type('git checkout -b better-docs');
  type("git commit -am 'Explain setup'");
  expect(original().queryByText('Explain setup')).toBeNull();
  type('git push origin fix-typo');
  expect(screen.getByRole('log')).toHaveTextContent('There is no branch called fix-typo. Yours is better-docs.');
  type('git push -u origin better-docs');
  fireEvent.click(screen.getByRole('button', { name: 'Open the pull request' }));
  expect(original().getByText('Pull request open')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'See it merged' }));
  expect(original().getByText('Explain setup')).toBeInTheDocument();
  expect(screen.getByText('That’s a complete contribution')).toBeInTheDocument();
});

it('explains a wrong command without moving on, and fills in the right one', () => {
  open();
  type('git push');
  expect(screen.getByRole('log')).toHaveTextContent('This step happens on GitHub');
  fireEvent.click(screen.getByRole('button', { name: 'Fork the project' }));
  type('git clone https://github.com/original/project.git');
  expect(screen.getByRole('log')).toHaveTextContent('This step needs: git clone https://github.com/you/project.git');
  fireEvent.click(screen.getByRole('button', { name: 'Type it for me' }));
  fireEvent.click(screen.getByRole('button', { name: 'Run' }));
  expect(screen.getByText('Remember where the original is')).toBeInTheDocument();
});

it('shows live issues, and recovers when GitHub does not answer', async () => {
  const working = respond;
  respond = url => url.includes('/issues') ? Response.json({ detail: 'GitHub is not answering right now.' }, { status: 503 }) : working(url);
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent('GitHub is not answering right now.');
  respond = working;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect((await screen.findByText(issue.title)).closest('a')).toHaveAttribute('href', issue.url);
});

it('shows class totals only when there are some, and introduces the mentor without a company', async () => {
  open();
  expect(await screen.findByText('340')).toBeInTheDocument();
  const mentor = screen.getByRole('region', { name: 'Vikas Patel' });
  expect(within(mentor).getByAltText('Portrait of Vikas Patel')).toHaveAttribute('src', '/vikas-patel.jpg');
  expect(mentor).toHaveTextContent('Ex-Infosys');
  expect(mentor).toHaveTextContent('Cloud, DevOps and system design');
  expect(mentor).not.toHaveTextContent(/bitwise|founder/i);
  cleanup();
  invalidateApiCache();
  respond = url => Response.json(url.includes('/issues') ? [issue] : { total_students: 0, total_prs: 0, merged_prs: 0 });
  open();
  await screen.findByText(issue.title);
  expect(screen.queryByText('See class progress')).toBeNull();
});
