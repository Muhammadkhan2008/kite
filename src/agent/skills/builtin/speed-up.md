---
name: speed-up
description: Make a website, API or program faster, with numbers before and after.
icon: zap
words: slow, faster, performance
---

1. Measure first and keep the numbers: http_time, http_load, lighthouse_check, postgres_explain, bundle_size. Say what is slow for whom.
2. Pages, usually in this order: pictures too big (image_convert to WebP in the size shown), too much JavaScript (split by page, drop libraries), letters that block, no compression or cache headers, layout that jumps because sizes are missing.
3. API: many small queries in a loop become one; an index for the slow one; only the columns that are needed; pages instead of whole tables; things that can wait go after the answer. Cache last, with a clear rule for when it is thrown away.
4. Programs: find the hot part with the profiler before changing anything (node --cpu-prof, python -m cProfile).
5. Change one thing, measure again, keep it only if it helped. Run the tests.
6. Report a small table: before, after, what was done. Say what the next step would bring.
