# Privacy in Kite

Last changed: 22 December 2026

Kite is a code editor that works on your phone. It has no analytics and sends
no usage data to its maker. This page says what leaves the phone, and when.

## What stays on the phone

- Your projects, terminal files, settings and chat history.
- Your API keys, access tokens and the Kite Cloud sign-in. The phone encrypts
  them with a key from the Android Keystore. On a phone without a working
  Keystore they are kept in the app's private storage instead.
- Android's cloud backup and phone-to-phone transfer leave Kite's data out.

## What leaves the phone, and why

- **AI agent and chat.** Your message, the project's file list, and the files,
  command output and web pages the agent reads for the task go to the AI
  provider you chose. That provider's own terms apply.
- **Kite Cloud**, only if you sign in to it. The same data goes through Kite's
  server to an AI provider named on the Kite Cloud page. Files that look like
  secrets (.env, keys, keystores, credentials) are not sent, also when another
  provider read them earlier in the same chat. When a command prints the values
  of the project's `.env` files, they are blanked out.
- **Web search and pages** the agent opens: the search words and addresses go
  to the search service and those websites.
- **Extensions, updates and packages.** Kite asks GitHub for the extension
  list and for a new version (only if you allowed the update check). Alpine
  packages, agent CLIs and AI models come from their own servers when you
  install them.
- **Git, SFTP, FTP and servers you add**: only what you send to them.

Agent CLIs such as Claude Code, Codex, OpenCode and Gemini are separate
programs with their own privacy terms.

## What Kite Cloud keeps

- Your account number and the name or e-mail you signed in with. Sign-in is
  handled by Clerk.
- A one-way hash of your sign-in, never the sign-in itself.
- A one-way hash of your e-mail address, so one mailbox has one account.
- For each request: the time, the model, the number of tokens and whether it
  worked. Messages, code and answers are not stored.
- These request counts are deleted after 90 days.
- The server runs on Render with a Supabase database. Like any web host, they
  may log network addresses for a short time.
- The app's maker can see this account and usage list to run the service, and
  can change limits or block an account. Every such change is logged.

**Delete account and data** on the Kite Cloud page removes the account, its
sign-ins and its usage at once. Until the next day the server keeps one-way
hashes (account number, e-mail address) with that day's counts, so deleting an account does not reset the daily
limit. If the account was blocked, the hashes stay so the block stays.

## Permissions

- **Storage**: to open and save your projects.
- **Notifications**: to show that a terminal or server is still running.
- **Install apps**: to open Android's installer for a Kite update.
- **Internet**: for everything in "What leaves the phone".

## Questions

Open an issue at https://github.com/Muhammadkhan2008/kite/issues. Please do
not put keys, tokens or private code in an issue.
