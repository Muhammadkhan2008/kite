---
name: git-helper
description: Clean Git work: branches, commits, conflicts, and getting lost work back.
icon: git
words: merge conflict, rebase, git history
---

1. git_status and git_log before anything. Never throw away changes that are not committed: git_stash_save or a commit on a branch first.
2. One commit is one idea. The first line says what it does ("Add price filter"), up to about 70 letters, then why when it is not obvious. Look at git_diff with staged before each one: no secrets, no debug lines, no build results.
3. Work on a branch, bring in main often. Conflicts: read both sides and what each wanted (git_log of the file), keep both meanings, then run the tests. Never pick one side for all files.
4. Published history stays: git_revert, not a reset and a forced push.
5. Lost something? git_reflog shows where the branch was; a new branch at that commit brings it back. A deleted file: git_file_history, then git_restore with from.
6. A secret was committed: replace it at its provider first. Then talk about cleaning the history, which changes it for everybody.
