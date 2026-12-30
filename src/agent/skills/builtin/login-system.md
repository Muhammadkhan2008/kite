---
name: login-system
description: Add accounts, login, roles and password reset to an app.
icon: vpn_key
words: login, sign up, signup, authentication, oauth
---

1. Prefer something proven when it fits: Clerk, Supabase Auth, Auth.js, Django's own. Write it yourself only when the user wants no outside service.
2. Yourself: argon2id or bcrypt (cost 12). Sessions in the database with a random id of 32 bytes, only its hash stored; cookie HttpOnly, Secure, SameSite=Lax, ends after a time, new id after login. For an app without cookies: short access token and a refresh token that changes with each use.
3. The same message and about the same time for a wrong name and a wrong password. A limit for tries per account and per address. Email in lower case and unique.
4. Reset: a random token that works once, ends in 30 minutes, stored as a hash; the answer never says whether the account exists; all sessions end after the change.
5. Rights on the server for each request: logged in, role, owner of the thing. The page only hides what is not allowed.
6. Tests: sign up, double sign up, login, wrong password, logout really ends the session, user B cannot reach A's data, expired and used reset tokens.
7. First admin: by a command on the server, never "the first who signs up".
