# Series Lab — a draft rehearsal room for LoL coaches

Cloud9 x JetBrains Hackathon 2026 · Category 2 (LoL Macro Scouting & Draft).
Rehearse alternative series plans with picks, bans, prior-pick locks,
player pool impact, scenario comparisons, and a printable coach report.
Built with React, Vite, and Tailwind.

## Run it

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3100

Run the unit and browser checks with `npm test` and `npm run test:e2e` from
`frontend`. Install the browser once with `npx playwright install chromium`.
The browser checks exercise drafting, branching, comparison, reload, PDF
generation, a basic narrow-screen keyboard path and a mocked cloud failure;
they are not a backend security, accessibility or print-layout audit.

## How to use

1. Start a fictional demo or configure teams, format and player champion pools.
2. Click champions in the grid as each ban/pick turn comes up. The demo supplies fictional pools, not a pre-completed draft.
3. Review each player's available pool and low-depth warning below the board.
4. Finish the game, mark the winner, start the next — earlier picks lock (🔒). Editing an earlier game requires confirmation and deletes later games.
5. Branch from a selected game, revise the branch, and compare scenarios at a shared start-of-game boundary. Revising an earlier game removes later games after confirmation; advance again before comparing that later boundary.
6. Hit Report for all scenario histories, pool counts and differences against the first scenario, then Print or Save as PDF. Everything autosaves locally in this browser; clearing site data removes it.

## Rehearsal assumptions

Prior-game picks are unavailable to both teams for both picks and bans; bans do
not carry over. This ban restriction is an application assumption, not a
verified official competition rule. Formats vary; do not treat this as rules
compliance. Riot's [2025 explanation](https://lolesports.com/en-SG/news/lol-esports-in-2025)
describes global prior-pick locks and separate standard bans, but does not
clarify whether a prior pick can be chosen as a standard ban. Pool counts use unique configured champions minus prior-game picks
at the start of the selected game, not current-game picks or bans. A configured
pool with fewer than three available champions is flagged as low depth; an empty
pool is unconfigured. These counts are not recommendations or predictions.

## Data

Champion roster is bundled; portraits use the Riot Data Dragon CDN (pinned v16.23.1). If portraits fail, champion names remain visible. No API key needed. The legacy storage key is retained as a migration backup; malformed data is not overwritten without confirmation.

## Optional cloud workspace

Provision a Supabase project and apply migrations in order using the Supabase CLI or SQL editor: `supabase/migrations/20261128000000_workspaces.sql`, then `supabase/migrations/20261128000001_workspace_size_limit.sql`. For an existing deployment, apply only the new migration; do not rerun or alter the applied migration. Verify the constraint on the intended database. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `frontend/.env.local` to the project URL and its public publishable/anon key, then restart Vite or rebuild. These variables are embedded in the frontend: never use a service-role or secret key. Without configuration the app remains local-only.

Enable email/password authentication and configure email confirmation, SMTP, site URL and allowed redirect URLs for your HTTPS deployment in Supabase Auth. Sign up or sign in, then open the cloud workspace. A local backup is imported only after explicit confirmation and remains in browser storage. Cloud edits are in memory until **Save cloud**; export the current draft before leaving or reloading if needed. A conflicting or failed save retains edits and blocks further saves: it may already have reached the server, so export, reload the cloud workspace and reconcile manually. Restore accepts valid version 1 workspace JSON files up to 1 MiB, and asks before replacing the current draft. In local mode this replaces the browser workspace; in cloud mode it changes only the editor and preserves any conflict block. Invalid cloud data is not overwritten by the app. Signing out detaches the draft without deleting it; opening the local backup replaces the in-memory draft only after confirmation.

For password recovery, add the exact frontend URL (including its path, without query or fragment) to Supabase Auth's allowed redirect URLs, for example `http://localhost:3100/` for local development and the HTTPS application URL for production. The reset email must use Supabase's confirmation link and redirect back to that URL. Enter the email and select **Send reset email**, open the link, then enter and confirm a new password. The request response is deliberately generic and does not guarantee delivery, including when the service fails or rate limits the request. Recovery signs the user in; cancel signs out the current session only, leaving the draft in memory. An expired or used link requires a new email. Supabase controls password policy, rate limits and the effect of password changes on other sessions; verify those settings for your deployment. Configure and verify SMTP and email delivery in Supabase separately; the frontend does not configure SMTP. Do not share reset links or put secrets in frontend environment variables. Test recovery with a real Supabase project and its configured redirects before deployment; mocked browser tests cannot verify email delivery or backend security.

The migrations restrict reads with RLS and deny direct client writes; the authenticated function derives the owner from the token and checks the expected revision atomically. The new constraint limits PostgreSQL's JSONB text representation to 1,048,576 bytes, not the uploaded file size or compressed storage size. Existing oversized rows remain readable but cannot be updated until reduced; the `NOT VALID` constraint still checks new inserts and updates. A file under the restore limit can exceed the server limit after JSONB normalization. Run `supabase/tests/workspace_size_limit.sql` as a privileged operator on a disposable migrated database (it rolls back). Before deployment verify RLS and concurrent updates with two real accounts and independent sessions, test backups and recovery, and complete the release gates in `PRODUCTION.md`. No live service verification is implied.

## JetBrains tools used

- Junie assisted with implementation and validation. No claim is made about other tools or human workflows.
