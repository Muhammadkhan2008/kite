---
name: translate-app
description: Make a site or app speak more languages, also from right to left such as Urdu and Arabic.
icon: translate
words: translate, translation
---

1. Find every text people see: pages, messages of the server, emails, errors, alt and aria-label, titles. Put them in one file per language with keys that say the place (cart.empty).
2. Whole sentences with named gaps ({name}, {count}), never pieces put together. Plurals with Intl.PluralRules or the library's own. Dates, numbers and money with Intl.
3. Right to left: dir on html, logical CSS (margin-inline-start, text-align: start), arrows mirrored, numbers and code left to right with bdi. Letters that have the script (Noto Nastaliq Urdu needs a bigger line height).
4. Translate meaning and tone, short enough for buttons. Mark what a native speaker should check.
5. Choose by the user's setting, then the browser; remember it; the address or lang attribute shows it.
6. Check: a key that is missing falls back and is reported; each page in each language at phone width; the longest language does not break the layout.
