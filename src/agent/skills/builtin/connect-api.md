---
name: connect-api
description: Connect the project to an outside API: payments, maps, messages, AI, anything with a key.
icon: link
words: webhook, third-party api, their api
---

1. Read the API's own documentation now (web_search, read_url), not from memory: address, version, login, limits, prices, test mode.
2. The key stays on the server, in .env. Never in a page or an app. Ask the user for it by naming the variable; do not ask them to paste it into the chat.
3. Try one call with http_request before writing code. Keep the real answer as an example for the tests.
4. One module of the project knows this API: it sets a time limit (10-30 s), tries again only for 429 and 5xx with growing pauses, uses an idempotency key where money moves, turns errors into messages people understand and logs the request id.
5. Webhooks: check the signature on the raw body, answer fast, do the work after, and expect the same event twice.
6. Test mode until the user says otherwise. Tell them what it costs, the limits, and how to change the key.
