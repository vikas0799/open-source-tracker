/**
 * Adds a class list to the leaderboards: npm run import-class -- <file.json> [address]
 * The file holds a list of { batch, uid, name, campus, github, codeforces, leetcode, portfolio }. Students that are
 * already there, by batch and UID, get the details from the file. Nobody is removed.
 * The address is http://localhost:3000 unless given. Set TEACHER_PASSWORD if the site asks for it.
 */
import { readFileSync } from 'node:fs';

const [file, address = 'http://localhost:3000'] = process.argv.slice(2);
if (!file) {
  console.error('Usage: npm run import-class -- <file.json> [address]');
  process.exit(1);
}

let cookie = '';

async function send(path, body) {
  const response = await fetch(new URL(path, address), {
    method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof answer.detail === 'string' ? answer.detail : JSON.stringify(answer.detail ?? `HTTP ${response.status}`);
    throw new Error(response.status === 401 && !cookie ? `${detail} Set TEACHER_PASSWORD and run this again.` : detail);
  }
  cookie ||= response.headers.get('set-cookie')?.split(';')[0] ?? '';
  return answer;
}

try {
  const students = JSON.parse(readFileSync(file, 'utf8'));
  if (process.env.TEACHER_PASSWORD) await send('/api/session', { password: process.env.TEACHER_PASSWORD });
  const { saved } = await send('/api/class', { students });
  console.log(`Saved ${saved} students at ${address}. Their results appear on the leaderboards within a few minutes.`);
} catch (error) {
  console.error(`Nothing was imported: ${error.message}`);
  process.exitCode = 1;
}
