# Kite Cloud

Lets people use Kite Agent **without their own API key**. The provider key
stays on this server. Each user signs in with GitHub, gets a daily limit,
and sees their usage and reset time in the app.

Until a server is set, the app shows Kite Cloud as **Coming soon**.

## What it stores

| Kept | Not kept |
| --- | --- |
| GitHub user id and username | Prompts, code, file contents |
| Sign-in sessions (only a SHA-256 hash of the token) | GitHub access tokens (used once, then dropped) |
| Usage list: time, model, input/output token counts, status | The provider key never reaches the phone |

Usage rows and expired sessions are deleted after `RETENTION_DAYS` (daily
cron). **Delete account and data** in the app removes everything at once.

## Deploy (Cloudflare Workers, free tier)

1. Create a GitHub OAuth App: GitHub › Settings › Developer settings ›
   OAuth Apps › New. Any homepage/callback URL. Tick **Enable Device Flow**.
   Copy the **Client ID**.
2. Get an API key from an OpenAI-compatible provider (DeepSeek, OpenRouter,
   Groq, Gemini's OpenAI endpoint…). Set `UPSTREAM_URL`, `MODEL` and
   `PROVIDER_NAME` in `wrangler.toml`.
3. In this folder:

   ```sh
   npx wrangler login
   npx wrangler d1 create kite-cloud        # paste the id into wrangler.toml
   npx wrangler d1 execute kite-cloud --remote --file schema.sql
   npx wrangler secret put UPSTREAM_KEY
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler deploy
   ```

4. Open `https://<your-worker>.workers.dev/v1/status`. It must say `"ok": true`.
5. Test on a phone first: Kite › Settings › AI Agent › **Kite Cloud server
   (testing)** › paste the worker URL. Do the clean-account check below.
6. When it passes, put the URL in `src/lib/brand.js` (`cloudUrl`) and ship a
   release. Everyone then sees Kite Cloud instead of Coming soon.

## Limits and cost

`DAILY_REQUESTS`, `DAILY_TOKENS` and `MAX_OUTPUT_TOKENS` cap what one user
can spend per day (reset 00:00 UTC). You pay the provider for all users, so
set these from your provider's price. No payment is collected from users.

## Clean-account check (before you advertise it)

On a phone with **no provider key saved**:

1. Sign in with GitHub. The page shows the model, plan limits and usage 0.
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
node dev-server.js --fake    # fake GitHub and fake model, no network
```

Tests: `npx vitest run cloud/test` from the repository root.
