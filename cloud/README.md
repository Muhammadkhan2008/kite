# Kite Cloud

Lets people use Kite Agent **without their own API key**. The provider key
stays on this server. Each user signs in (Clerk: Google or email), gets a
daily limit, and sees their usage and reset time in the app.

Until a server is set, the app shows Kite Cloud as **Coming soon**.

## Many providers and keys

Kite Cloud can use many OpenAI-compatible providers and keys at once (for
example several DeepSeek, Kimi, GLM or OpenRouter keys). The owner adds them
on **`<server>/admin`** (Clerk sign-in; only ids in `ADMIN_USER_IDS`):

- **Models**: one per line, `kite-name` or `kite-name = provider-model-id`.
  Users pick a model in Kite › Settings › AI › Model.
- **Limits per key**: requests per minute, requests at once, tokens per day
  (0 = no limit) and a priority (lower is tried first).
- A request goes to the first key that serves the model and has room. A key
  that answers 429 is paused (Retry-After or 60 s), a refused key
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
| Sign-in sessions (only a SHA-256 hash of the token) | Clerk or GitHub tokens (checked once, then dropped) |
| Sign-ins waiting for approval (10 minutes) | The provider key never reaches the phone |
| Usage list: time, model, provider, input/output token counts, status | |
| Provider keys, encrypted (admin page) | |

Usage rows, expired sessions and old sign-ins are deleted after
`RETENTION_DAYS` (daily). **Delete account and data** in the app removes
everything at once.

## Deploy: Render + Supabase + Clerk

1. **Supabase**: run `schema.pg.sql` (SQL editor or a migration). It makes
   the `kite_cloud` schema and the `kite_cloud_server` role, hidden from the
   Data API and from `anon`/`authenticated`. Give the role a password:
   `ALTER ROLE kite_cloud_server WITH LOGIN PASSWORD '...';`
2. **Clerk**: create an application. Copy its publishable key (`pk_...`).
3. **Render**: new Web Service from this repository, root directory
   `cloud`, build `npm install --omit=dev`, start `node server.js`, health
   check `/v1/status`. Environment:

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

`DAILY_REQUESTS`, `DAILY_TOKENS` and `MAX_OUTPUT_TOKENS` cap what one user
can spend per day (reset 00:00 UTC). You pay the provider for all users, so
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
store test runs when `KITE_TEST_DATABASE_URL` points at a database with
`schema.pg.sql` applied (as `kite_cloud_server`).
