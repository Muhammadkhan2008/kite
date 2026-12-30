---
name: accessibility
description: Make a page usable for everybody: keyboard, screen reader, contrast, small screens.
icon: account_circle
words: accessibility, a11y, screen reader
---

1. Use the right element: button for actions, a for places, label for each input, nav, main, h1-h3 in order. ARIA only where no element does it.
2. Keyboard: everything can be reached and used with Tab, Enter, Space and Esc, in the order it looks. Focus can be seen. A dialog takes the focus, keeps it and gives it back.
3. Names: every icon button has an accessible name; pictures have alt that says what they mean, or alt="" when they decorate; errors are text next to the field and are announced (aria-live).
4. Seeing: text contrast 4.5:1, big text and controls 3:1 (colors_contrast). Never only colour. Works at 200 % zoom and 320 px width without sideways scrolling.
5. Touch targets 44 px or more. Motion stops with prefers-reduced-motion. lang is set.
6. Check with html_check and lighthouse_check, then go through the page with the keyboard only. Tools find about a third of the problems.
