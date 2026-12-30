---
name: backend-api
description: Build or extend a REST API with validation, errors, a database and tests.
icon: compare_arrows
words: rest api, api server, endpoint
---

1. List the resources and the calls first. Nouns in the address, the method is the verb: GET /api/orders?status=open&limit=20, POST /api/orders, PATCH /api/orders/:id. Version it (/api/v1) when others will use it.
2. Status codes: 200, 201 with the new thing, 204, 400 for wrong input with the field's name, 401 not logged in, 403 not allowed, 404, 409 conflict, 429 too many, 500 without inside details.
3. Check input at the edge with a schema (zod, pydantic). Unknown fields are refused or ignored on purpose. Limits on text length, numbers, page size and body size.
4. Data belongs to someone: every query of private data also asks for the owner's id. Test that user B cannot read or change what user A made.
5. Database: migrations as files, indexes for what is looked up, transactions when two writes belong together, a pool with a small limit on a small server.
6. A health address that also checks the database. Close the server cleanly on SIGTERM.
7. Tests that start the app on a free port and call it: the normal way, wrong input, not allowed, not found. Run them.
8. Show the user the calls as a short table and one working example.
