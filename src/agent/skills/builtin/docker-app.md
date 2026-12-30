---
name: docker-app
description: Put an app into Docker with a small, safe image and a compose file with its database.
icon: file_copy
words: docker, docker compose, dockerfile
---

1. .dockerignore first: node_modules, .git, .env, build results.
2. Dockerfile in two stages: build with everything, run with only what is needed. A slim or alpine image with a fixed main version. Copy the lock file and install before copying the code, so the cache helps. A user that is not root. HEALTHCHECK. CMD as a list, so that signals arrive.
3. compose.yaml: the app, the database with a named volume and a health check, depends_on with condition: service_healthy, restart: unless-stopped, ports of the database not published. Secrets from .env.
4. compose_check, compose_up, compose_list, compose_logs, then call the app with http_request.
5. Test what people forget: compose_down and compose_up keep the data; the app waits for the database; it stops within a few seconds.
6. On a small VM: docker_info shows how much room images take; build there only when there is enough memory, else use swap or build elsewhere.
