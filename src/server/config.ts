/** Settings are read on each use, so tests and local restarts pick up changes. */
const env = (name: string) => process.env[name]?.trim() ?? '';

function positive(name: string, fallback: number) {
  const value = Number(env(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const config = {
  get databaseUrl() { return env('DATABASE_URL') || env('POSTGRES_URL'); },
  get githubToken() { return env('GITHUB_TOKEN'); },
  get githubApiUrl() { return (env('GITHUB_API_BASE_URL') || 'https://api.github.com').replace(/\/+$/, ''); },
  get groqApiKey() { return env('GROQ_API_KEY'); },
  /** Opens the student pages and their API. */
  get teacherPassword() { return env('TEACHER_PASSWORD'); },
  get cronSecret() { return env('CRON_SECRET'); },
  get timezone() { return env('DEFAULT_TIMEZONE') || 'Asia/Kolkata'; },
  /** The scheduled run skips students synced more recently than this. */
  get syncIntervalMinutes() { return positive('SYNC_INTERVAL_MINUTES', 240); },
};
