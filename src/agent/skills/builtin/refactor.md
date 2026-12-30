---
name: refactor
description: Make code simpler without changing what it does.
icon: wand
words: refactor, refactoring
---

1. Tests first: run them. If the part has none, write a few that hold its behaviour of today.
2. Say what is wrong in one sentence (too long, doubled, a name that lies, a module that knows too much) and what it will look like.
3. Small steps, each one working: rename, take out a function, move, delete what nobody uses (find_uses). Run the tests after each. Commit each.
4. Do not mix in new features, new libraries or another style. Keep the public names, or change every use.
5. Fewer lines is not the aim; fewer things to know at once is. Do not make a general solution for one case.
6. Look at the whole diff at the end (git_diff): each change must be needed for the sentence of step 2.
