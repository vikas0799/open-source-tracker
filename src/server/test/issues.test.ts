import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/issues/route';

const call = (language: string) => GET(
  new NextRequest(`https://campusmerge.test/api/issues?language=${encodeURIComponent(language)}`), { params: Promise.resolve({}) });

const issue = (repository: string, number: number, title = `Issue ${number}`) => ({
  html_url: `https://github.com/${repository}/issues/${number}`, title, comments: 1, updated_at: '2026-12-29T10:00:00Z',
  repository_url: `https://api.github.com/repos/${repository}`,
});

afterEach(() => vi.unstubAllGlobals());

it('mixes projects, skips titles visitors cannot read and searches only the chosen language', async () => {
  const fetcher = vi.fn(async (url: string) => Response.json({
    items: url.includes('/search/repositories')
      ? [{ full_name: 'busy/app', stargazers_count: 5000 }, { full_name: 'Quiet/Lib', stargazers_count: 2000 }]
      : [...Array.from({ length: 12 }, (_, i) => issue('busy/app', i + 1)), issue('busy/app', 50, '修复错误'), issue('Quiet/Lib', 99)],
  }));
  vi.stubGlobal('fetch', fetcher);
  const found = await (await call('C++')).json();
  expect(found).toHaveLength(9);
  expect(found.slice(0, 2).map((i: { repository: string; stars: number }) => [i.repository, i.stars])).toEqual([['busy/app', 5000], ['Quiet/Lib', 2000]]);
  expect(found.some((i: { title: string }) => i.title === '修复错误')).toBe(false);
  const queries = fetcher.mock.calls.map(([url]) => new URL(url).searchParams.get('q'));
  expect(queries[0]).toContain('language:"C++"');
  expect(queries[1]).toContain('(repo:busy/app OR repo:Quiet/Lib)');
});

it('rejects other languages before asking GitHub, and hides the reason for a failure', async () => {
  const fetcher = vi.fn(async () => new Response('secret detail', { status: 403 }));
  vi.stubGlobal('fetch', fetcher);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect((await call('Python" repo:private/app')).status).toBe(422);
  expect(fetcher).not.toHaveBeenCalled();
  const failed = await call('Python');
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain('secret');
});
