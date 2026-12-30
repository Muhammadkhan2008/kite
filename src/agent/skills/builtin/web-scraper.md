---
name: web-scraper
description: Collect public data from websites politely and keep it in a file or database.
icon: file_downloadget_app
words: scrape, scraper, scraping, crawler
---

1. Is there an API, a feed or a download? Use that. Read robots.txt and the site's terms; do not go behind a login, a paywall or a block, and do not collect private data about people.
2. Try one page with http_request. If the data is in the HTML or in a JSON answer, no browser is needed. Otherwise Playwright on a VM.
3. One request at a time with a pause of a second or more, an honest User-Agent, stop at 429 or 403. Keep pages in a cache while developing.
4. Take values by stable marks (data attributes, headings, JSON-LD), not by long CSS paths. A missing field is recorded as missing, not guessed.
5. Store with address and time, a unique key, and update instead of adding twice.
6. Check: count against what the site shows, look at five random rows. Say when the site's structure changed instead of saving nonsense.
