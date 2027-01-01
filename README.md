# 2027 Bingo

A year-long bingo game for friends. Each player turns 25 personal goals into a 5x5 card. Whoever completes the most lines by 31 December 2027 wins.

Live site: https://bingo-2027-pearl.vercel.app

<p>
  <img src="docs/screenshots/finished-line.png" width="240" alt="A card with one finished line highlighted and another goal marked as done">
  <img src="docs/screenshots/leaderboard.png" width="240" alt="Leaderboard with places, finished lines, goals and points">
  <img src="docs/screenshots/activity.png" width="240" alt="Activity feed with a finished goal, its note and emoji reactions">
  <img src="docs/screenshots/results.png" width="240" alt="Final results page naming the winner, the standings and moments of the year">
</p>

## What works now

- Google sign-in, groups of up to 10 players, and invite links
- One fixed layout for everyone, so each line has exactly one hard goal, two 3s, one 2 and one 1
- A card builder: paste a list, swap goals of the same difficulty, shuffle, and automatic draft saving
- Locking, once all 25 squares are filled
- Edits to a locked card, once every other player approves
- Marking goals as done with an optional note and proof photo, and undoing them
- Progress counters, such as 118 of 300, or 4 times a week for 13 weeks
- Challenges: a goal keeps counting unless more than half of the other players reject it
- An activity feed with emoji reactions, and open pages that update within about 10 seconds
- A leaderboard that ranks finished lines, then points, then who got there first
- Friends' cards, read-only, once they are locked
- A short celebration when a line is finished, without movement for people who prefer less
- A final results page when the game ends. Cards are read-only after that.
- One card in several groups, so a goal is marked as done only once
- Up to 2 goals hidden from each group, chosen before or after locking. Friends there see only their difficulty and whether they are done.
- Light and dark colours

## The layout

| | | | | |
|---|---|---|---|---|
| 3 | 4 | 3 | 2 | 1 |
| 3 | 2 | 1 | 3 | 4 |
| 1 | 3 | 5 | 3 | 2 |
| 4 | 3 | 2 | 1 | 3 |
| 2 | 1 | 3 | 4 | 3 |

Rows, columns and diagonals each add up to 13, or 14 through the centre. Nobody can finish a line without a 4 or the 5.

## How it fits together

```mermaid
flowchart LR
  Phone[Player's phone] --> Site[Next.js on Vercel]
  Site -->|signed-in requests| Functions[Database functions]
  Functions --> Tables[(PostgreSQL tables)]
  Site -->|photos| Storage[(Private photo storage)]
  Phone -->|Google sign-in| Auth[Supabase Auth]
  Auth --> Site
```

Browsers cannot write to the tables. Every change goes through a database function that checks who is asking, whether the card is locked, the fixed layout and the end date. Lines and places are worked out from the stored goals on every visit, so the browser never sends a score. Each membership of a group points to a card, which is how several groups can share one. Row Level Security limits what each player can read.

Proof photos are in a private storage bucket. The page shrinks each photo before sending it, which also removes its location, and friends open it through a signed link that lasts a minute. Open pages ask for a short fingerprint of the group every 10 seconds and reload their data only when it changes.

Built with Next.js, TypeScript, Tailwind CSS, Supabase, Vitest and Playwright.

## Try it without an account

You need Node.js 22 or later.

```bash
npm install
npm run demo
```

Open http://localhost:3000 and pick an invented player. The demo runs the real database migrations in memory and forgets everything when it stops. To try the results page, run `curl -X POST http://localhost:54329/demo/end-games`.

## Set up the real site

The [deployment guide](docs/deployment.md) covers Supabase, Google sign-in, Vercel, updates and common problems. For local work against a real database, copy `.env.example` to `.env.local`, fill it in and run `npm run dev`.

## Backups

Supabase's free plan keeps no backups, so a GitHub Actions workflow saves an encrypted copy of the database every Sunday and keeps it for 90 days. Proof photos are not included. Add two repository secrets under Settings, Secrets and variables, Actions:

- `BACKUP_DATABASE_URL`: the session pooler address from Connect in Supabase, with the database password filled in
- `BACKUP_PASSWORD`: a random password of at least 24 characters. Keep a copy somewhere safe, because the backups cannot be opened without it.

To check it, open Actions, Weekly backup and choose Run workflow. GitHub switches off scheduled workflows after 60 days without a commit and emails you first. The same page turns them on again.

To restore into a new, empty project, check out the version of this repository from the day of the backup, create its tables with `npx supabase db push --remote`, download the backup and run:

```bash
gpg --decrypt bingo-backup-<date>.sql.gz.gpg | gunzip > private/restore.sql
psql "<database address>" -1 -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f private/restore.sql
```

## Tests

```bash
npm test                 # game rules and database security
npx playwright install chromium
npm run build            # needs the values in .env.local
npm run test:browser     # two players on a phone-sized screen
```

The browser tests use the demo server, so build with `NEXT_PUBLIC_SUPABASE_URL=http://localhost:54329` first.

## Privacy

Keep real goals in the `private/` folder, which Git ignores. Never commit names, goals or photos of real players.
