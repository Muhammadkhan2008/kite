---
name: security-check
description: Look for security holes in the user's own project and fix them.
icon: httpslock
words: security, vulnerability, vulnerabilities
---

Only for projects of the user. Do not test other people's servers.
1. Secrets: secrets_scan, git_search_history for keys that were removed. A key that was ever pushed must be replaced at its provider, not only deleted.
2. Packages: npm_audit or pip list with known problems. Update what is reachable first.
3. Go through each way in (every route, form, upload, webhook) and ask:
   - Is the input checked on the server? Does it reach SQL, a shell, a file path, HTML, a redirect or a request to another server without being made safe?
   - Who may do this? Is the owner checked in the query, not only in the page?
   - Can somebody try passwords or fill the disk without a limit?
4. Login: passwords with argon2 or bcrypt; cookies HttpOnly, Secure, SameSite=Lax; tokens that end; the same answer for an unknown user and a wrong password.
5. Browser: a Content-Security-Policy without unsafe-inline where possible, no secrets in the bundle, CORS for exact addresses only.
6. Server: ssh_settings, ports_open (a database must not listen to the world), security_updates, services not as root.
7. Report by weight: what an attacker could do, where, the fix. Fix with a test that tries the attack on the local copy. Say what you did not check.
