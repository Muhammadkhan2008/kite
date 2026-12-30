---
name: update-packages
description: Bring the packages of a project up to date without breaking it.
icon: update
words: update packages, update dependencies, outdated
---

1. Start from a clean state: git_status is empty, tests pass now. If they do not, say so first.
2. npm_outdated and npm_audit, or pip_outdated. Sort: security problems, small updates, big versions.
3. Small ones together, then the tests, then a commit. Each big version alone: read its list of breaking changes (web_search, read_url), change the code, test, commit.
4. Framework, compiler and runtime last, and one at a time.
5. Look at the running app, not only at the tests: start it and open the main pages.
6. Do not force: no --force or --legacy-peer-deps to hide a conflict; find out which package holds it back.
7. Report: updated, held back and why, what the user should look at.
