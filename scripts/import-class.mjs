/**
 * Adds a class list to the leaderboards on this computer: npm run import-class -- <file.json> [address]
 * The file holds a list of { batch, uid, name, campus, github, codeforces, leetcode, portfolio }. Students that are
 * already there, by batch and UID, get the details from the file. Nobody is removed.
 * The app must be running (npm run dev). Its address is http://localhost:3000 unless given.
 */
import { readFileSync } from 'node:fs';

const [file, address = 'http://localhost:3000'] = process.argv.slice(2);
if (!file) {
  console.error('Usage: npm run import-class -- <file.json> [address]');
  process.exit(1);
}

try {
  const students = JSON.parse(readFileSync(file, 'utf8'));
  const response = await fetch(new URL('/api/class', address), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ students }),
  }).catch(() => { throw new Error(`${address} did not answer. Start the app with npm run dev.`); });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.detail ?? `HTTP ${response.status}`);
  console.log(`Saved ${answer.saved} students at ${address}. Choose "Send to live site" there to publish them.`);
} catch (error) {
  console.error(`Nothing was imported: ${error.message}`);
  process.exitCode = 1;
}
