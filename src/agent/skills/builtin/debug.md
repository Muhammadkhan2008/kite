---
name: debug
description: Find the real cause of a bug and prove that it is fixed.
icon: error_outline
words: crash, crashes, stack trace, debug, bug, not working
---

1. Reproduce it first, with the smallest input or command. Write down what happens and what should happen. Without a way to see it fail you cannot know it is fixed.
2. Read the whole error, the first one before the last one. Look at the line it names and at what calls it.
3. Make a list of 2-4 possible causes with what would prove or rule out each. Test the cheapest one first. Change one thing at a time. Print values instead of guessing them.
4. When it worked before: git_log, git_diff, git_search_history show what changed.
5. Halve the problem: does the data arrive right? Does the function return right? Does the page show what it got?
6. Fix the cause, not the place where it shows. If the same mistake can be elsewhere, look with find_uses.
7. Write a test that fails without the fix. Run it, and the ones around it.
8. Take out what you printed for the search. Tell the user: cause, fix, how you know.
Stop and say so when you tried three ideas and know nothing more: then more facts are needed, not more changes.
