---
name: write-tests
description: Add tests that catch real mistakes, with the tools the project already has.
icon: document-checked-outline
words: write tests, unit test, test coverage
---

1. See how the project tests now (npm_scripts, the test folder) and do the same. Without any: vitest for JavaScript, pytest for Python.
2. Choose what is worth it: rules of the business, money, rights, parsing, dates, everything that broke before. Not getters, not the framework.
3. For each: the normal case, the edges (empty, one, many, longest, zero, negative, other letters like اردو, time zones), wrong input, and what happens when the network or the database fails.
4. A test says in its name what must be true. Prepare, do, check. Real code as far as possible; replace only what is slow or outside. No sleeping: wait for the thing.
5. See each new test fail once: break the code for a moment, or write the test before the fix. A test that cannot fail proves nothing.
6. Run all, twice. Never delete or weaken a test to make it pass; if a test is wrong, say why.
