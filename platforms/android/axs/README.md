# Terminal server (axs)

`libaxs.so` serves the terminals and language servers on 127.0.0.1. It is
[acodex_server](https://github.com/bajrangCoder/acodex_server) (MIT, 0.2.16, commit
`f7a2f39`) with `kite.patch`:

- **A key.** Every app on the phone can reach 127.0.0.1, and a web page can open
  a WebSocket to it. The original answers all of them, so another app could run
  commands in Kite. With `AXS_KEY_FILE` set, requests without the key get 401.
  Only `/status` of the terminal server stays open. `TerminalKey.java` makes the
  key, `src/lib/terminalKey.js` sends it. If the file is missing, the server
  does not start.
- It no longer looks for updates of itself on GitHub, and does not log headers.

`build.sh` builds the three files again. The F-Droid flavour, which Kite does
not publish, downloads the original server and has no key.
