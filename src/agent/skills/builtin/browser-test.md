---
name: browser-test
description: Test a website like a person, with the browser on the cloud VM.
icon: check_circle_outline
words: browser test, e2e, playwright
---

1. Write the ways through the site first: what a visitor does, step by step, and what must be seen at the end.
2. vm_start_screen, vm_open the address. Before each click look at the picture and take the middle of the thing. After each step look again: did it happen?
3. Go through: the first look (does it load whole, is anything cut or on top of each other?), each link in the menu, each form with right input, with empty fields and with wrong input, the back button, a reload in the middle.
4. Phone width: open the browser's own device mode (vm_key ctrl+shift+m in Firefox) or a narrow window, and do the main way again.
5. For each mistake write: where, what you did, what happened, what should happen. Then fix it in the code and do the same steps again.
6. For something that will be tested often, write it down as a Playwright test.
7. Report: ways tested, passed, failed, fixed, not tested. Do not call something tested that you only read.
