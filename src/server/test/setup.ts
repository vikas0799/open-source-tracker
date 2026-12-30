import { afterEach, beforeEach, vi } from 'vitest';
import { background } from './helpers';

// Work scheduled after a response is collected here, and tests decide when to run it.
vi.mock('next/server', async original => ({
  ...await original<typeof import('next/server')>(),
  after: (task: () => Promise<void>) => { background.push(task); },
}));

// Tests start without students. The real file has its own test.
vi.mock('../../../data/students.json', () => ({ default: [] }));

beforeEach(() => {
  for (const name of ['DATABASE_URL', 'POSTGRES_URL', 'GROQ_API_KEY', 'CRON_SECRET', 'PUBLISH_KEY', 'LIVE_URL', 'DEFAULT_TIMEZONE']) {
    vi.stubEnv(name, '');
  }
  vi.stubEnv('GITHUB_TOKEN', 'test-token');
  vi.stubEnv('GITHUB_API_BASE_URL', 'https://github.test');
  for (const level of ['warn', 'error', 'info'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

afterEach(() => {
  background.length = 0;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
