# StudyBoard

A calm, responsive study kanban board. Runs entirely on your computer using **Node.js 18+**, with no npm packages, build step, CDN, or external service.

## Start

- **Windows:** double-click `start.bat`.
- **Linux:** run `./start.sh` (or `sh start.sh`).

The launcher starts the server, then opens your default browser. Linux browser auto-opening uses `xdg-open` if available; on headless systems open the printed URL yourself. Keep the terminal open; press **Ctrl+C** to stop.

Alternatively, on either system:

```sh
node server.js
```

Open **http://127.0.0.1:3000**. No `npm install` is needed. The server binds only to your computer’s loopback interface. If the port is occupied, choose another port; the app does not stop other processes.

## Use

- Add, edit (pencil), and delete tasks, with optional notes and due dates.
- Drag a card between **To do**, **Doing**, and **Done** with a mouse, or use its arrow buttons on a phone or keyboard.
- Dates before today are marked **Overdue**, unless the task is done. Today is based on your browser’s local date.
- Search titles, notes, and due dates; press `/` to focus search.
- Toggle light/dark theme in the header. The initial theme follows your system; your choice stays in this browser.
- Changes save immediately to the server. New data folders start with three editable example tasks; deleting all tasks leaves an empty board, including after restarting.

## Configuration and data

Set `PORT` (default `3000`) and/or `DATA_DIR` before starting. Port `0` selects a free port and prints the actual URL; the launcher opens it correctly.

Linux:

```sh
PORT=4000 DATA_DIR="$HOME/my-study-data" ./start.sh
```

Windows Command Prompt:

```bat
set "PORT=4000"
set "DATA_DIR=%USERPROFILE%\my-study-data"
start.bat
```

By default, `tasks.json` is stored in:

- Windows: `%LOCALAPPDATA%\StudyBoard` (falls back to your home folder’s `AppData\Local\StudyBoard`).
- Linux: `$XDG_DATA_HOME/studyboard`, or `~/.local/share/studyboard` if unset.

Paths are constructed with Node’s `path` and `os` APIs. `DATA_DIR` may be absolute or relative to the server’s working directory. Back up `tasks.json` while the server is stopped. To restore, stop the app and replace that file. Corrupt storage causes startup to fail rather than silently overwriting your work.

Writes are serialized and saved by replacing a temporary file. Run **one server process per data folder**. This is a single-user local app, not a hosted multi-user service: there is no authentication, multi-process locking, or cross-tab live synchronization. Refresh another tab to see changes made elsewhere. Keep it bound to loopback; do not expose it through a public proxy.

## JSON API

| Method | Route | Result |
| --- | --- | --- |
| GET | `/api/tasks` | All tasks |
| POST | `/api/tasks` | Create task (`201`) |
| PUT | `/api/tasks/:id` | Replace editable fields (`200`) |
| DELETE | `/api/tasks/:id` | Delete task (`204`) |

Send JSON objects with `title` (required, 1–160 trimmed characters), `notes` (optional, up to 5000 characters), `due` (optional empty string or valid `YYYY-MM-DD`), and `status` (`todo`, `doing`, or `done`; defaults to `todo`). PUT uses the same full-object format; omitted optional fields reset to defaults. IDs and creation timestamps are server-controlled. Errors are JSON objects with an `error` message.

The server serves only files inside `public/`, rejects traversal and symlinks escaping that directory (`403`), malformed URLs or JSON and invalid fields (`400`), oversized JSON request bodies above **100 KiB / 102,400 bytes** (`413`, including chunked requests), missing resources (`404`), and unsupported methods (`405`). User text is rendered as text, not HTML. Security headers restrict scripts/styles to local files. Requests must use `127.0.0.1`, `localhost`, or `[::1]` with the server's actual port; arbitrary Host values are rejected to prevent DNS rebinding. Browser Origin headers must match that exact local origin, and cross-site/same-site subresource requests are rejected using Fetch Metadata. Normal links to the app and command-line clients without browser headers still work. These checks protect against other websites, not malicious local programs or browser extensions.

## Tests

```sh
node --test
```

Or `npm test` if npm is installed. Tests use `node:test` and real HTTP requests on an OS-assigned free port with temporary data folders. They cover static files, CRUD, restart persistence, concurrent writes, validation, invalid JSON, both body-limit modes, path traversal, corrupt-storage protection, DNS-rebinding Host rejection, foreign/opaque Origin rejection, Fetch Metadata checks, unchanged storage after blocked requests, and normal same-origin API use. They do not touch your real board.
