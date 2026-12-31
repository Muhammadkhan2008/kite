# Kite Cloud

Lets people use Kite Agent **without their own API key**. The provider key
stays on this server. Each user signs in (Clerk: Google or email), gets a
daily limit, and sees their usage and reset time in the app.

Until a server is set, the app shows Kite Cloud as **Coming soon**.

## ApiDoct in front

With `APIDOCT_URL` and `APIDOCT_KEY` set, Kite Cloud asks only
[ApiDoct](https://github.com/Muhammadkhan-2008/apidoct), a gateway that keeps
all provider keys, picks a key and model for each request and counts their
limits. The console then has an **ApiDoct** tab in place of Providers:

- **Models for Kite's users**: tick what the app offers. Nothing ticked:
  users get `auto`, ApiDoct's own choice. **Test** asks each ticked model.
- **Find models** under a key: what its provider offers today; a ticked model
  is added after it answered a question with that key.
- **Keys**: add, test with a real question, turn off, delete, and own limits per key (requests
  per minute and day, tokens per day). A key goes in and is never shown again.
- **Every model**: on or off, its limits and how strong it is. ApiDoct turns a
  model off itself when its provider drops it. Also here: the way ApiDoct chooses (balanced, fastest, …), and
  today's requests.

| Kite Cloud | ApiDoct | |
| --- | --- | --- |
| `APIDOCT_URL` | | its https address |
| `APIDOCT_KEY` | `UNIFIED_API_KEY` | opens the chat |
| `APIDOCT_ADMIN_TOKEN` | `MANAGEMENT_TOKEN` | opens the management, at least 32 characters |
| `APIDOCT_BACKUP_TOKEN` | `FREEAPI_DB_BACKUP_TOKEN` | opens `/v1/gateway/backup`, at least 32 characters |

A free host empties ApiDoct's disk at every start. So ApiDoct sends its
database here a few seconds after each change (`FREEAPI_DB_BACKUP_URL` =
`<PUBLIC_URL>/v1/gateway/backup`), encrypted with `FREEAPI_DB_BACKUP_KEY`,
which only ApiDoct has, and loads it at its next start. The last five starts
are kept in `kite_cloud.gateway_backup`. Set `KEYS_WRITE_ONLY=true` there, so
no address hands out a key.

A sleeping ApiDoct is woken when a signed-in user opens Kite, and a
question waits for it (up to about a minute and a half).

## Many providers and keys

Without ApiDoct, Kite Cloud talks to the providers itself.

Kite Cloud can use many OpenAI-compatible providers and keys at once (for
example several DeepSeek, Kimi, GLM or OpenRouter keys). The owner adds them
on **`<server>/admin`**, the founder console (see below):

- **Models**: one per line, `kite-name` or `kite-name = provider-model-id`.
  Users pick a model in Kite › Settings › AI › Model.
- **Limits per key**: requests per minute, requests at once, tokens per day
  (0 = no limit) and a priority (lower is tried first).
- A request goes to the first key that serves the model and has room. A key
  that answers 429 is paused for that model (as long as it says, or 60 s), a refused key
  (401/403/402) for 10 minutes, a failing one (5xx, unreachable) for 30 s, and
  the next key is tried. Other errors (e.g. context too long) go to the user.
- **Test** sends a one-word request to check a key and model.
- Keys are sealed with AES-256-GCM using `PROVIDER_KEY_SECRET` (32 random
  bytes, base64) before they reach the database, and are never sent back
  (only the last 4 characters).

Check each provider's terms before sharing its keys with your users or
combining several accounts.

`UPSTREAM_URL`, `UPSTREAM_KEY` and `MODEL` still add one provider from the
environment, tried after the stored ones.

## Founder console (`/admin`)

One page to run Kite Cloud from a phone. Sign in with Clerk.

| Tab | What it does |
| --- | --- |
| Overview | Users, today's requests, tokens, failures and active users; the last 7 or 30 days (every day, quiet ones as 0); use by model and by provider key, and requests no key could take; users per plan; the health of the database, the server and every provider key; the server's own errors since it started |
| Users | Search, filter (active today, own limits, blocked, plan) and sort; usage today and all time; Details (use against the limits, plan, use per model, last 30 requests); Block (signs out everywhere), Sign out, personal daily limits (empty = the plan's, 0 = none), Delete, Make team member |
| Plans | Named sets of daily limits, longest answer and models, given to users under Details; deleting one puts its users back on the default plan. Nothing is sold |
| Team | The founder appoints people by their Clerk id (`user_…`, shown to them on `/admin`) as Admin, Support or Viewer, changes or removes them |
| Providers | Providers, keys, models and per-key limits, with Test. With ApiDoct set up this tab is called ApiDoct (see above) |
| Settings | Plan (requests and tokens per day, longest answer of at least 256 tokens), the email users write to for a bigger plan (public), per-model daily limits (e.g. `opus = 20`; ids no provider offers are flagged), sign-ups open or closed, a maintenance message (stops all chat), an announcement for the app. An emptied number box keeps its old value |
| Log | Every change made on the page, who made it (by name) and when; settings show old → new (never keys) |

Roles:

| Role | Can |
| --- | --- |
| Founder | everything, and appoint the team. Set on the server: `OWNER_USER_IDS` (or `ADMIN_USER_IDS`); cannot be removed on the page |
| Admin | users (block, limits, delete), providers, settings |
| Support | see everything, block and sign out users |
| Viewer | see everything |

Only a founder can block, sign out or delete a founder's own Kite account.
Daily limits reset at 00:00 UTC.

### How requests are counted

- Only answered requests count. Failed and stopped ones are listed, not
  counted. After as many stopped requests as the daily limit the user has to
  wait for the next day: the providers worked on them.
- Requests still running count toward both limits (tokens with the most they
  may use), so many at once cannot pass them (per server process; run one
  instance).
- An answer without a believable usage is counted by its length.
- The app sends an `Idempotency-Key`. A retry after a lost connection gets
  the first answer, kept in memory for a minute, and counts once.
- Stop in the app (`POST /v1/chat/stop`) ends the request at the provider.
- Deleting an account removes the user, sessions and usage. A one-way hash
  of the account id with that day's counts stays until the next day (for as
  long as it was blocked), so deleting does not reset a limit or a block.
- A person is known by the mailbox too (`email` in Clerk's session token): a
  deleted and new Clerk sign-in with the same address, or `a.b+c@gmail.com`
  for `ab@gmail.com`, is the same account. Only a hash made with
  `PROVIDER_KEY_SECRET` is stored, never the address.
- At most 20 new accounts a day from one connection (`JOINS_PER_DAY`), and
  none with Clerk's test addresses (`+clerk_test`).

In Clerk, block disposable addresses and subaddresses, and set these session
token claims:
`{"email": "{{user.primary_email_address}}", "email_verified": "{{user.email_verified}}"}`

`GET /v1/health` answers `{ok, database, version}` with the running commit,
503 when the database is down: use it as the host's health check.

Settings saved on the page win over the env defaults (`PLAN_NAME`,
`DAILY_REQUESTS`, `DAILY_TOKENS`, `MAX_OUTPUT_TOKENS`) and apply within a few
seconds, without a redeploy.

## How sign-in works

1. The app asks the server for a code (`POST /v1/auth/device`).
2. The app opens `<server>/signin?code=XXXX-XXXX` in the browser. That page
   signs the user in with Clerk and shows the code; the user taps **Link**.
3. The page sends Clerk's short-lived session token once
   (`POST /v1/auth/approve`). The server checks it with Clerk's public keys
   (no Clerk secret key is stored) and marks the code approved.
4. The app polls `POST /v1/auth/token` and gets its own Kite session.

Without `CLERK_PUBLISHABLE_KEY` the server uses GitHub's device flow
instead (`GITHUB_CLIENT_ID`).

## What it stores

| Kept | Not kept |
| --- | --- |
| Clerk user id and a display name | Prompts, code, file contents |
| A hash of the mailbox, made with the server's secret | The address behind that hash |
| Sign-in sessions (only a SHA-256 hash of the token) | Clerk or GitHub tokens (checked once, then dropped) |
| Sign-ins waiting for approval (10 minutes) | The provider key never reaches the phone |
| Usage list: time, model, provider, input/output token counts, status | |
| Provider keys, encrypted (admin page) | |
| Team members, console settings and a log of console changes | |
| After an account is deleted: a one-way hash of its id with that day's counts, until the next day (longer if it was blocked) | |

Usage rows, expired sessions and old sign-ins are deleted after
`RETENTION_DAYS` (daily). **Delete account and data** in the app removes
the user, sessions and usage at once.

## Deploy: Render + Supabase + Clerk

1. **Supabase**: run `schema.pg.sql` (SQL editor or a migration). It makes
   the `kite_cloud` schema and the `kite_cloud_server` role, hidden from the
   Data API and from `anon`/`authenticated`. Give the role a password:
   `ALTER ROLE kite_cloud_server WITH LOGIN PASSWORD '...';`
2. **Clerk**: create an application. Copy its publishable key (`pk_...`).
3. **Render**: new Web Service from this repository, root directory
   `cloud`, build `npm install --omit=dev`, start `node server.js`, health
   check `/v1/health`. Environment:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | `postgres://kite_cloud_server.<project-ref>:<password>@<pooler-host>:5432/postgres` (Supabase › Connect › Session pooler host) |
   | `CLERK_PUBLISHABLE_KEY` | `pk_...` |
   | `PUBLIC_URL` | the service URL, e.g. `https://kite-cloud.onrender.com` |
   | `PROVIDER_KEY_SECRET` | 32 random bytes, base64 (`openssl rand -base64 32`) |
   | `ADMIN_USER_IDS` | your Clerk user id(s), comma separated (open `/admin` once to see yours) |
   | `UPSTREAM_URL`, `UPSTREAM_KEY`, `MODEL`, `PROVIDER_NAME` | optional single provider from the environment |
   | `PLAN_NAME`, `DAILY_REQUESTS`, `DAILY_TOKENS`, `MAX_OUTPUT_TOKENS`, `RETENTION_DAYS` | limits |

4. Open `<PUBLIC_URL>/admin`, sign in, add providers, press **Test**.
   `<PUBLIC_URL>/v1/status` must then say `"ok": true` and list the models.
5. Test on a phone first: Kite › Settings › AI Agent › **Kite Cloud server
   (testing)** › paste the URL. Do the clean-account check below.
6. When it passes, put the URL in `src/lib/brand.js` (`cloudUrl`) and ship a
   release. Everyone then sees Kite Cloud instead of Coming soon.

A service made from the public repository URL does not deploy by itself on
push: deploy from the Render dashboard (or connect GitHub to Render).

Render's free plan sleeps after 15 idle minutes; the first request after
that takes up to a minute. A Clerk development instance shows a
"Development mode" badge; a production instance needs your own domain.

## Deploy: Cloudflare Workers (alternative)

Uses D1 (`schema.sql`) and GitHub sign-in. Create a GitHub OAuth App with
**Enable Device Flow**, then in this folder:

```sh
npx wrangler login
npx wrangler d1 create kite-cloud        # paste the id into wrangler.toml
npx wrangler d1 execute kite-cloud --remote --file schema.sql
npx wrangler secret put UPSTREAM_KEY
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler deploy
```

## Limits and cost

The plan on the console's Settings tab (defaults: `DAILY_REQUESTS`,
`DAILY_TOKENS`, `MAX_OUTPUT_TOKENS`) caps what one user can spend per day
(reset 00:00 UTC). Per-model limits and a user's own limits can be lower or
higher. You pay the provider for all users, so
set these from your provider's price. No payment is collected from users.

## Clean-account check (before you advertise it)

On a phone with **no provider key saved**:

1. Sign in. The page shows the model, plan limits and usage 0.
2. Ask the agent for a small app over several files. Review the diff card,
   Undo one file, Keep the others. Run it.
3. Stop a task midway, then Resume.
4. Use up the limit (set `DAILY_REQUESTS` low on a test worker): the agent
   must say the limit is used up and when it resets.
5. Break the provider key on a test worker: the app must say Kite Cloud is
   unavailable, and the usage list must show the failure as not counted.
6. Delete the account. Signing in again starts with usage 0.

## Develop

```sh
node dev-server.js --fake    # fake GitHub sign-in and fake model, no network
```

Tests: `npx vitest run cloud/test` from the repository root. The Postgres
store test and the console test also run on Postgres when
`KITE_TEST_DATABASE_URL` points at a **test** database with `schema.pg.sql`
applied (as `kite_cloud_server`, with TRUNCATE granted there only). The
console test empties its tables, so add `--no-file-parallelism`.
