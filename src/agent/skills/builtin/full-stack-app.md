---
name: full-stack-app
description: Build a complete web app: pages, API, database, login if needed, running and tested end to end.
icon: stars
words: web app, full stack, backend, admin page, admin panel, dashboard, database
---

1. Say in a few lines: what a user can do, the data (tables and how they relate), the API (method, address, input, answer), the pages. Choose boring, well-known tools that fit the machine: on a VM with 1-2 GB, Node with Express or Fastify, or Python with FastAPI, and PostgreSQL or SQLite. On the phone, Node or Python with SQLite.
2. Order: database and its migrations, API, a test of the API with http_request, then the pages, then both together. After every part, run it.
3. Backend: check every input on the server, answer with proper status codes and one shape for errors ({"error": {"code", "message"}}), use parameters in SQL and never put text together, limit body size, log errors but not secrets. Settings come from the environment; .env is in .gitignore and .env.example shows the names. secret_make makes secrets.
4. Pages: one small module that talks to the API. Each list has a loading, an empty and an error state. Buttons cannot be pressed twice. After a change the page shows the new state.
5. Serve pages and API from one address (nginx or the backend itself): then no CORS is needed. If they are apart, allow exactly the page's address.
6. Prove it works: create, read, change and delete through the page; reload; restart the server and see that the data is still there; send wrong input and see a clear message; do it at phone width.
7. Write a README with how to start, the settings and the API. Finish with the address to open and what is still missing.
