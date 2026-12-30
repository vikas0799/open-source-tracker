import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/assistant/route';
import { shortcut, type Plan } from '../assistant';
import { db, now, type Row } from '../db';
import { addPullRequest, addStudent, call, DAY, insert, reset } from './helpers';

beforeEach(reset);

const ask = (question: string, more: object = {}) => call(POST, '/assistant', { body: { question, ...more } });

/** Replaces the language model. Returns the request bodies it received. */
function mockModel(reply: Partial<Plan> | Response | Error) {
  vi.stubEnv('GROQ_API_KEY', 'secret-key');
  const plan = { report: 'summary', period: 'all', metric: 'total', students: [], limit: 5, guidance: '', ...reply };
  const bodies: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    bodies.push(init.body as string);
    if (reply instanceof Error) throw reply;
    return reply instanceof Response ? reply : Response.json({ choices: [{ message: { content: JSON.stringify(plan) } }] });
  }));
  return bodies;
}

describe('direct questions', () => {
  it.each([
    ['Alex vs Sam', ['Alex', 'Sam'], 'all'], ['compare Alex and Sam last 7 days?', ['Alex', 'Sam'], '7d'],
    ['@alex versus sam lee compare their last 1 week performance', ['@alex', 'sam lee'], '7d'],
    ['Priya vs प्रिया शर्मा this month', ['Priya', 'प्रिया शर्मा'], 'this_month'],
    ["Sean O'Brien vs Al for the last 90 days", ["Sean O'Brien", 'Al'], '90d'],
  ])('understands "%s"', (question, students, period) => {
    expect(shortcut(question)).toMatchObject({ report: 'summary', students, period });
  });

  it.each(['Who is best?', 'toString', 'vs', 'compare Alex'])('leaves "%s" to the model', question => {
    expect(shortcut(question)).toBeUndefined();
  });
});

describe('choosing students', () => {
  beforeEach(async () => {
    await addStudent('slee', { display_name: 'Sam Lee' });
    await addStudent('sray', { display_name: 'Sam Ray' });
    await addStudent('samuel', { display_name: 'Samuel Okoro' });
    await addStudent('alex');
    await addStudent('gone', { is_active: false });
  });

  it('offers a choice when a first name is shared', async () => {
    const { json } = await ask('sam vs alex last 7 days');
    expect(json.answer).toBe('Which “sam” do you mean?');
    expect(json.choices).toEqual([
      { label: 'Sam Lee', username: 'slee', question: '@slee vs alex last 7 days' },
      { label: 'Sam Ray', username: 'sray', question: '@sray vs alex last 7 days' },
    ]);
  });

  it.each([
    ['samuel vs alex', 'Student comparison · all time'], ['nobody vs alex', 'No active student matches “nobody”'],
    ['gone vs alex', 'No active student matches “gone”'], ['@sam vs alex', 'No active student matches “@sam”'],
    ['alex vs @alex', 'Those names match the same student'], ['Summarize this student', 'Open a student profile'],
  ])('answers "%s"', async (question, answer) => {
    expect((await ask(question)).json.answer).toContain(answer);
  });
});

it('scores a comparison from outside work, program history and stars', async () => {
  const [a, b] = [await addStudent('alex', { display_name: 'Alex' }), await addStudent('sam')];
  await addPullRequest(a.id, { repository_owner: 'Meshery', repository_name: 'meshery', title: 'Good work' });
  await addPullRequest(a.id, { status: 'CLOSED_UNMERGED' });
  await addPullRequest(a.id, { repository_name: 'big' });
  await addPullRequest(a.id, { status: 'OPEN' });
  await addPullRequest(a.id, { repository_owner: 'alex', repository_name: 'own' });
  await insert('repository_stats', { full_name: 'acme/big', stars: 1200, checked_at: now() });
  const { json } = await ask('Sam vs Alex');
  const [sam, alex] = json.comparison.students;
  expect([sam.id, alex.id]).toEqual([b.id, a.id]);
  expect(sam).toMatchObject({ total: 0, score: null, points: null, merge_rate: null, examples: [] });
  // Two of three outside pull requests merged. Meshery counts for 5 program years, acme/big for 3 star levels.
  expect(alex).toMatchObject({
    total: 5, external_merged: 2, external_closed: 1, owners: 2, merge_rate: 60,
    points: { acceptance: 1.33, volume: 0.2, reach: 0.16 }, score: 1.69,
  });
  expect(alex.examples).toHaveLength(3);
  expect(json.comparison.owners.map((owner: { name: string }) => owner.name)).toEqual(['acme', 'Meshery']);
});

describe('reports', () => {
  let students: Row[];
  beforeEach(async () => {
    students = [await addStudent('a'), await addStudent('b'), await addStudent('c', { last_synced_at: null })];
    await addPullRequest(students[0].id, { created_at_github: now(-DAY) });
    await addPullRequest(students[0].id, { created_at_github: now(-2 * DAY), status: 'OPEN' });
    await addPullRequest(students[0].id, { created_at_github: now(-9 * DAY) });
    await addPullRequest(students[1].id, { created_at_github: now(-10 * DAY), repository_name: 'lib' });
  });

  it.each([
    [{ report: 'ranking', metric: 'merge_rate', period: '7d' }, ['@a 50.0% of 2 PRs']],
    [{ report: 'ranking', metric: 'total' }, ['@a 3 PRs', '@b 1 PR']],
    [{ report: 'improving', period: '7d' }, ['@a +1 PR']],
    [{ report: 'repositories', period: '14d' }, ['acme/app 3 PRs', 'acme/lib 1 PR']],
    [{ report: 'sync', limit: 1 }, ['@c Never synced']],
    [{ report: 'summary', students: ['a'] }, ['@a 3 created · 2 merged · 1 open · 0 closed unmerged · 66.7% merge rate']],
  ] as [Partial<Plan>, string[]][])('answers %j', async (plan, rows) => {
    mockModel(plan);
    const { json } = await ask('Something custom');
    expect(json.source).toBe('custom');
    expect(json.rows.map((row: { label: string; value: string }) => `${row.label} ${row.value}`)).toEqual(rows);
  });

  it('does not mistake a missing sync for inactivity', async () => {
    const { json } = await ask('Who opened no PRs in 14 days?');
    expect(json).toMatchObject({ answer: '0 synced students with no recorded PRs · last 14 days. Excluded 1 never synced.', rows: [] });
  });

  it('summarizes the class', async () => {
    expect((await ask('Summarize the last 7 days')).json.answer).toBe(
      'Class summary · last 7 days\n2 of 3 active students synced.\n2 created · 1 merged · 1 open · 0 closed unmerged · 50.0% merge rate');
  });
});

describe('language model', () => {
  it('receives only the question', async () => {
    await addStudent('private-name', { display_name: 'Private Name' });
    const bodies = mockModel({ report: 'help', guidance: 'A merged PR was accepted.' });
    expect((await ask('What is a merged PR?', { previous: 'Hi', student_id: 1 })).json.answer).toBe('A merged PR was accepted.');
    expect(JSON.parse(JSON.parse(bodies[0]).messages[1].content)).toEqual({ previous: 'Hi', question: 'What is a merged PR?', profile_open: true });
    expect(bodies[0]).not.toMatch(/private-name|Private Name|secret-key/);
  });

  it.each([
    [new Response('{}', { status: 401 }), 502], [new Response('{}', { status: 429 }), 429], [new Response('oops', { status: 500 }), 502],
    [new Response('{"choices":[]}'), 502], [new DOMException('', 'TimeoutError'), 504], [new TypeError('fetch failed'), 502],
    [{ report: 'delete' } as unknown as Plan, 502],
  ])('handles a failure', async (reply, status) => {
    mockModel(reply);
    const result = await ask('Something custom');
    expect(result.status).toBe(status);
    expect(result.text).not.toMatch(/oops|secret/);
  });

  it('is limited, while direct questions keep working', async () => {
    const bodies = mockModel({ report: 'help' });
    for (let call = 0; call < 10; call++) expect((await ask('Something custom')).status).toBe(200);
    expect((await ask('Something custom')).status).toBe(429);
    expect(bodies).toHaveLength(10);
    expect((await ask('Summarize the last 7 days')).status).toBe(200);
    // The next minute allows more calls, until the daily limit.
    await db.query("UPDATE assistant_calls SET called_at = called_at - interval '2 minutes'");
    expect((await ask('Something custom')).status).toBe(200);
    await db.query("INSERT INTO assistant_calls SELECT $1::timestamp - interval '1 hour' FROM generate_series(1, 100)", [now()]);
    expect((await ask('Something custom')).status).toBe(429);
    await db.query("UPDATE assistant_calls SET called_at = called_at - interval '1 day'");
    expect((await ask('Something custom')).status).toBe(200);
  });

  it('needs a key and valid input', async () => {
    expect((await ask('Something custom')).status).toBe(503);
    for (const body of [{ question: ' ' }, { question: 'x'.repeat(501) }, { question: 'x', extra: 1 }, { question: 'x', student_id: 0 }]) {
      expect((await call(POST, '/assistant', { body })).status).toBe(422);
    }
  });
});
