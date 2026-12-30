# CampusMerge

CampusMerge helps teachers and mentors follow their students' GitHub pull requests. It finds every public pull request a student has opened, shows whether it was merged, is still open or was closed, and offers charts, rankings, comparisons and a CSV export.

It has more for a class:

- **Home** introduces the mentor and helps students make their first contribution: a practice terminal, live beginner issues, fixes for common Git mistakes and answers to common questions.
- **Leaderboards** rank each batch on Codeforces, on LeetCode and on both together, and list the students' portfolios.
- **Opportunities** collects internships, hackathons, contests, open-source programs and research internships.
- **Resources** links to study material.

It is one Next.js app: the pages, the API and the background sync all deploy together on Vercel, with a PostgreSQL database.

## Run it locally

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. Only this computer can open it. With `DATABASE_URL` empty, the app uses a built-in database stored in `.data/`, so there is nothing else to install.

Add a `GITHUB_TOKEN` to `.env.local` for real use. GitHub allows far fewer requests without one, and commit and line counts are only available with a token.

## Deploy on Vercel

1. **Import the repository** in Vercel. Leave **Root Directory** empty. If you already have a Vercel project for the old `frontend` folder, clear its Root Directory setting and set the framework to Next.js.
2. **Add a database.** [Neon](https://vercel.com/marketplace/neon/neon) from the Vercel Marketplace sets `DATABASE_URL` for you. Leave its connection name empty, or the variable gets a prefix the app does not look for. Choose Singapore as its region, because `vercel.json` runs the app there. For a class elsewhere, change both. To keep existing data, set `DATABASE_URL` to the database you already use.
3. **Add the other variables** from the table below, then redeploy. Variables only reach new deployments.
4. **Check it.** Open `/api/health`. It should show `"database": "ok"`. The tables are created on the first request.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string. `POSTGRES_URL` also works. |
| `PUBLISH_KEY` | To edit the lists | Accepts the lists you send from your computer. Random text of at least 32 characters, such as the output of `openssl rand -hex 32`. |
| `GITHUB_TOKEN` | Recommended | Token with public read access. |
| `CRON_SECRET` | For scheduled syncs | Random text of at least 16 characters, such as the output of `openssl rand -hex 32`. |
| `GROQ_API_KEY` | No | Lets the assistant answer typed questions. |
| `DEFAULT_TIMEZONE` | No | Where "today" and "this week" begin. Default: `Asia/Kolkata`. |
| `SYNC_INTERVAL_MINUTES` | No | The scheduled sync skips students synced more recently than this. Default: `240`. |

### Who can see what

There is no sign-in. **Everyone with the link can see every page**, including the students' names, colleges, results and pull requests. University IDs are only shown on your own computer. The site asks search engines not to list it.

The deployed site is read-only: it has no buttons for adding, editing, removing or syncing, and its server refuses such requests.

### Change the lists

Edit on your own computer, then send the lists to the live site:

1. Create a key with `openssl rand -hex 32`. Save it as `PUBLISH_KEY` in Vercel and redeploy.
2. Put the same `PUBLISH_KEY` and `LIVE_URL=https://your-site.vercel.app` into `.env.local`.
3. Run `npm run dev`, open http://localhost:3000 and make your changes.
4. Choose **Send to live site** in the navigation bar. It says what will be added, changed and removed, and asks before it does so.

This makes both lists on the live site equal to yours: the students with pull requests and the class behind the leaderboards. A student missing from your list is removed there, with their pull requests. An empty list is ignored. The live site then looks for new pull requests and results itself.

Anyone who has the key can change the live site, so keep it out of the repository. To replace it, set a new one in both places and redeploy.

### Scheduled sync

`vercel.json` starts a sync once a day at 20:30 UTC (2:00 AM in India). On the Hobby plan, Vercel allows one run a day and may start it at any time within that hour. **Send to live site** also starts one. The same run refreshes the leaderboards.

For more frequent syncs, either:

- change `schedule` in `vercel.json` on the Pro plan, for example to `*/15 * * * *`, or
- have another scheduler send a GET request to `/api/cron/sync` with the header `Authorization: Bearer <CRON_SECRET>`.

If you also turn on Vercel's Deployment Protection for your production address, create a **Protection Bypass for Automation** secret in the same settings and redeploy. A long scheduled sync uses it to continue in a new run, and other schedulers must send it as `x-vercel-protection-bypass`.

## How syncing works

- Each request saves a job in the database and then works on it in the background, with at most two jobs at a time. If a run stops partway, its job becomes available again after six minutes. An open Students page or the next scheduled run picks it up.
- A function runs for up to five minutes. When students remain, a scheduled sync continues in a new run, up to eight in a row.
- GitHub returns at most 1,000 results per search, so larger histories are split by date.
- When GitHub's rate limit is reached, the job waits and continues later. If GitHub returns incomplete results, the sync is marked as incomplete.
- Only pull requests the student opened are counted. One counts as merged only when GitHub reports a merge date.
- Private repositories appear only if the token can read them.

## Assistant

Open the robot in the corner. The quick questions and student comparisons, such as `Alex vs Sam last 7 days`, need no extra setup.

Other typed questions need a [Groq API key](https://console.groq.com/keys). CampusMerge sends Groq the question, the previous question and whether a student profile is open. It never sends student records or results, but names typed into a question are included. Groq only chooses a report. CampusMerge then runs it on your own database. Typed questions are limited to 10 a minute and 100 a day.

### Contribution score

Comparisons include a score from 0 to 5. It covers pull requests to repositories the student does not own, and leaves out open ones.

- **Acceptance, up to 2 points:** twice the share of decided pull requests that were merged.
- **Volume, up to 1 point:** 0.10 for each merge.
- **Project reach, up to 2 points:** the 20 highest-weighted merges count, at up to 0.10 each. A merge earns the higher of two values:
  - 0.02 for each year since 2022 that the owner took part in Google Summer of Code, LFX or Outreachy
  - 0.02, 0.04, 0.06, 0.08 or 0.10 when the repository has 100, 500, 1,000, 5,000 or 10,000 stars

The score describes activity and project reach, not code quality. Star counts are refreshed weekly in the time left after a sync, so scores can shift slightly.

Program participation comes from `src/server/program-history.json` and is not complete. To refresh it, review the names and years in `scripts/build-program-history.mjs`, run `npm run program-history` and check the diff.

## Student list

`data/students.json` holds the class list, one student per line:

```json
{"github_username": "octocat"}
```

The app adds new entries to its database on the next request after a restart or deploy, then reads their pull requests while the Students page is open. Each username is taken from the file once:

- A student deleted in the app stays deleted. Use **Add Student** on your computer to bring them back.
- Removing a line does not change the app.

Names come from the students' GitHub profiles during their first sync. Everyone who can see the repository can read this file, so keep real names, email addresses and other private details out of it.

## Leaderboards

The leaderboards have their own class list, kept only in the database. On your computer, add or edit one student at a time on the **Portfolios** page, or import a whole class from a JSON file:

```json
[{ "batch": 2025, "uid": "101", "name": "Asha Verma", "campus": "Main", "github": "octocat",
   "codeforces": "tourist", "leetcode": "https://leetcode.com/u/asha/", "portfolio": "-" }]
```

```bash
npm run import-class -- data/private/class.json
```

- `batch` is the year of admission. The page works out 1st year, 2nd year and so on from it, with a new year starting in July.
- Usernames and profile links both work. Leave a field out, or use `-`, when there is none.
- Importing again updates students with the same batch and UID. It never removes anyone.
- Choose **Send to live site** afterwards to publish the list.
- Git ignores `data/private/`. Keep files with real names there, because this list is not meant for a public repository.

Results are read again when someone opens a leaderboard and they are more than 10 minutes old. Codeforces allows one request every two seconds, so the first run takes a few minutes for each hundred students. LeetCode has no official API. CampusMerge uses the one behind its public profile pages, which can change without notice; the last results then stay visible. The number of questions on each site is read once a day.

## Opportunities

Internships, jobs, hackathons and contests are live. They come from [Himalayas](https://himalayas.app/api), the feed of [Bitwise School](https://www.bitwiseschool.com/), Codeforces and LeetCode, and are read again every one to six hours when someone opens a page. The job sites allow this only with a visible link to them, so keep the credit next to each job.

Programs, research internships and links are in `src/views/opportunities/content.ts`. Check their dates on the official sites each December.

## Home page

The text, links and mentor profile are in `src/views/home/content.ts`, and the photo is `public/vikas-patel.jpg`. Program dates change every year, so check them on the official sites each December.

Beginner issues come from GitHub's search: unassigned "good first issue" tickets in active projects with more than 1,000 stars. Results are kept for 30 minutes per language. They work without a `GITHUB_TOKEN`, but GitHub then allows only a few searches a minute.

## Development

```bash
npm test            # interface and server tests, using an in-memory database
npm run typecheck
npm run build
```

| Folder | Contents |
|---|---|
| `src/app` | Page, layout and API routes |
| `src/views`, `src/components` | Interface. `src/views/pages.ts` lists the pages in the navigation bar. |
| `src/services` | Browser API client |
| `src/server` | Database, GitHub sync, job queue, leaderboards, opportunities, reports and assistant |

### API

Everyone can read. Routes that change data work on your own computer. The deployed site accepts them only with the header `Authorization: Bearer <PUBLISH_KEY>`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | App and database status |
| `GET`, `POST` | `/api/students` | List or add students |
| `GET`, `PATCH`, `DELETE` | `/api/students/{id}` | Read, update or remove a student |
| `GET` | `/api/students/{id}/statistics` | Totals, repositories and organizations |
| `GET` | `/api/students/{id}/pull-requests` | A student's pull requests |
| `POST` | `/api/students/{id}/sync` | Sync one student |
| `POST` | `/api/sync-all` | Sync every active student |
| `GET` | `/api/sync-jobs/{id}` | Progress of a sync |
| `GET` | `/api/sync-status`, `/api/sync-logs` | Current and past syncs |
| `GET` | `/api/pull-requests` | Search all pull requests |
| `GET` | `/api/dashboard/summary` | Class totals |
| `GET` | `/api/dashboard/leaderboard`, `/api/dashboard/activity` | Rankings and activity |
| `GET` | `/api/reports/csv`, `/api/reports/summary` | CSV export and report totals |
| `GET`, `POST` | `/api/scopes` | List or add organizations and repositories to track |
| `PATCH`, `DELETE` | `/api/scopes/{id}` | Update or remove one |
| `GET` | `/api/issues?language=Python` | Beginner issues on GitHub |
| `GET` | `/api/opportunities` | Internships, jobs, hackathons and contests |
| `GET`, `POST` | `/api/class` | Leaderboard results, or add and update students |
| `DELETE` | `/api/class/{id}` | Remove a student from the leaderboards |
| `POST` | `/api/publish` | Send the lists on this computer to `LIVE_URL`. `?preview=true` only says what would change. |
| `PUT` | `/api/publish` | Replace both lists with the ones sent |
| `POST` | `/api/assistant` | Ask the assistant. Open to everyone, because it only reads. |
| `GET` | `/api/cron/sync` | Scheduled sync. Needs `CRON_SECRET`. |

## Troubleshooting

- **`/api/health` shows a database problem:** check `DATABASE_URL` and redeploy. If your provider uses its own certificate authority, as Supabase does, add `sslmode=no-verify` to the connection string. The connection stays encrypted, but the server's certificate is not checked.
- **GitHub rejects the token:** replace `GITHUB_TOKEN`, redeploy and choose **Send to live site**. On your own computer, sync one student.
- **Students are not syncing on schedule:** check that `CRON_SECRET` is set, then look at the job's log in Vercel.

## License

MIT
