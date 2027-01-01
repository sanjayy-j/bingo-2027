# Deployment guide

This sets up your own copy of 2027 Bingo on free plans. It takes about an hour. You need a GitHub, Google, Supabase and Vercel account, Node.js 22 or later, and Git.

Keep every password and key in a password manager. Never put one in the repository, an issue or a chat.

## 1. Create the database

1. Fork or copy this repository, then run `npm install` in it.
2. In [Supabase](https://supabase.com/dashboard), create a project. Pick the region closest to your players, because it cannot be changed later. Save the database password.
3. Turn off automatic exposure of new tables, either while creating the project or later in its Data API settings. The website only uses database functions.
4. Create the tables, rules and photo storage:

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push --remote
   ```

   The project ref is the random text in your project's address. Without `--remote`, the command looks for a database on your own computer.

5. Open **Database, Migrations** and check that every file in `supabase/migrations` is listed.

## 2. Publish the website

1. In [Vercel](https://vercel.com/new), import the repository. Vercel recognises Next.js, so keep the build settings.
2. Add these environment variables. `.env.example` lists them too.

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The publishable key from Project Settings, API Keys |
   | `CRON_SECRET` | Any long random text |

3. Deploy, and note the site's address.
4. Under **Settings, Functions**, pick the same region as the database. Pages load noticeably faster.

Supabase pauses free projects after a week of low activity. Vercel calls `/api/keep-awake` once a day to prevent that, using `CRON_SECRET`.

## 3. Turn on Google sign-in

1. In [Google Cloud](https://console.cloud.google.com), create a project and set up the consent screen. Add your site's address, and `/privacy` on it as the privacy policy. Change the contact address in `src/app/privacy/page.tsx` to your own first.
2. Create an OAuth client for a web application. Its redirect address is `https://<project-ref>.supabase.co/auth/v1/callback`.
3. In Supabase, open **Authentication, Sign In / Providers**. Turn on Google with the client's ID and secret, and turn off Email.
4. Under **Authentication, URL Configuration**, set the site URL to your address. Add two redirect URLs: `<your address>/auth/callback` and `http://localhost:3000/auth/callback`.
5. Back in Google Cloud, publish the app. Until then, only test users you list can sign in.

### Show your own address when players sign in

Until you do this, Google's page names the database's address, which looks odd to new players. Accounts stay the same.

1. In Google Cloud, open the OAuth client and add a second redirect address: `<your address>/auth/google`. Keep the first one.
2. In Vercel, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for **Production** only, and mark the secret as sensitive. Google shows a secret only once, so add a new one to the client if you no longer have it.
3. Redeploy, then sign in once to check. To go back, remove the two values and redeploy.

## 4. Check that it works

1. Sign in, create a group and save a few goals.
2. Open the invite link in a private window and sign in as someone else.
3. Open `<your address>/api/keep-awake`. It should say "Not allowed", because only Vercel knows the secret.

## 5. Protect `main`

Vercel publishes every change to `main`, so let only tested changes in. In GitHub, open **Settings, Rules, Rulesets** and add a branch ruleset for the default branch. Require the **Contributors** and **Quality** checks. Each one appears in the list after it has run once.

## 6. Turn on backups

Follow [Backups](../README.md#backups) in the README, then run the workflow once by hand.

## Updating the site

1. Make the change on a branch. Put database changes in a new file in `supabase/migrations`, and never edit one that has been applied.
2. Run the tests, push the branch and open a pull request.
3. If it has database changes, run `npx supabase db push --remote` **before** merging. New migrations should keep working with the version that is still online.
4. Merge once the checks pass. Vercel publishes it within a few minutes.

To go back to an earlier version, open the older deployment in Vercel and choose **Promote to Production**. This does not undo database changes.

## When something goes wrong

| What you see | Likely cause |
|---|---|
| Google says `redirect_uri_mismatch` | The OAuth client's redirect address is not exactly `https://<project-ref>.supabase.co/auth/v1/callback`. |
| Google says it after you set `GOOGLE_CLIENT_ID` | The client is missing `<your address>/auth/google`. |
| "Google sign-in did not finish" every time | The reason is in Vercel's logs. `invalid_client` means the secret is wrong. |
| Google says access is blocked | The app is still in testing. Publish it, or add the player as a test user. |
| Signing in ends on the wrong address | The site URL or redirect URLs in Supabase are missing your address. |
| "Could not load …" on every page | The database has not been updated, or an environment variable is wrong. Redeploy after changing one. |
| `db push` cannot connect to a local database | Add `--remote`. |
| The backup fails with "password authentication failed" | The password in `BACKUP_DATABASE_URL` is not the current database password. |
| Backups have stopped | GitHub switches off scheduled workflows after 60 days without a commit. Turn it back on under Actions, Weekly backup. |
| Nothing loads after a quiet week | The Supabase project was paused. Resume it from its dashboard. |
