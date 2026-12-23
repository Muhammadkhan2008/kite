# Kite

<p align="center">
  <img src="res/brand/kite-logo.svg" width="96" alt="Kite logo">
</p>

**An AI code editor for Android with an Alpine terminal.**

Describe what you want to build. The Kite agent plans it, creates and edits
the files, runs commands in Alpine Linux and shows every step so you stay in
control. Bring your own API key or sign in to Kite Cloud; nothing is charged by Kite.

## Features

### Agent
- Tool-calling agent, not just chat: lists, reads, searches, writes and edits files,
  opens them in the editor, runs commands in Alpine and starts dev servers in a terminal tab.
- Three permission levels: **Ask first**, **Auto-edit**, **Full auto**. Approvals
  show the exact command with Deny / Always / Allow. Paths cannot leave the workspace.
- Installs the Alpine terminal automatically the first time a command needs it.
- Reads the project's own rules (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules`), looks at
  pictures you add, and uses tools of [MCP](https://modelcontextprotocol.io) servers you connect.
- Goes on after a lost connection, a busy provider or a restart of the phone, with the finished steps kept.
  Every edit can be compared, accepted, rejected or undone.
- **AI Tab**: suggestions while you type, accepted with Tab.
- **Ask** mode for quick questions about the open file or selection, plus code actions:
  explain, review, write tests, refactor, fix, document, convert language, commit message.

### Agent CLIs
Install Codex CLI, Claude Code, OpenCode or Gemini CLI from **Extensions → Agent CLIs**.
Kite installs them in Alpine in the background and adds a chat for each one to the
sidebar; replies stream back from the CLI running in the open folder.

Agents that run in the terminal, also in Termux, can control Kite once you connect them
(`kite connect`): they open files and folders in the editor, read its problems, run
commands in a terminal you see and show the preview. `kite .` opens a folder from any shell.

### Bring your own key
OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Ollama
and any OpenAI-compatible server. Keys are encrypted with the Android Keystore and
never go to settings files or backups. See [PRIVACY.md](PRIVACY.md).

### Kite Cloud
Use the agent without your own key: sign in on the Kite Cloud page, which also says
when the service is not open. The server is in
[`cloud/`](cloud/README.md); its owner manages model providers, plans, users and
limits on its `/admin` page.

### Source control
Changed files, partial staging, commit, branches, conflicts, pull and push from the
sidebar, with Git in Alpine.

### Editor
- CodeMirror 6 editor with LSP, multi-cursor, search across files, SFTP/FTP and a web preview.
- Home screen with the same composer as the agent panel: type a task and it starts.
- Kite Dark and Kite Light design with matching editor and terminal themes, plus 10 more themes.

### Extensions
- **25 built-in extensions**, switchable from the Extensions panel: snippets,
  scratchpad, TODO tree, bookmarks, markdown outline, regex tester, JSON/Base64/URL/hash
  tools, UUID/lorem/password/date/colour generators, Alpine package presets, project
  runner and git quick actions.
- **Extension store** with 31 extensions, backed by [`extensions/registry.json`](extensions/README.md):
  all 31 are Kite-made (10 themes and 21 tools) and bundled with the app, so they install offline.
- Install any extension from GitHub (`owner/repo`), a `.zip` link or a file on the device.

### Terminal
Alpine Linux on proot with `apk`, a shared `/public` folder and storage access.

### Android apps on the phone
`kite-apk new` and `kite-apk build` make a signed APK in the terminal, from a web page or from
Java or Kotlin code, without Gradle or Android Studio. [`examples/kharcha`](examples/kharcha) is
an app that Kite's agent made and built this way.

## Download

Every push to `main` builds an APK with GitHub Actions
([`.github/workflows/kite-apk.yml`](.github/workflows/kite-apk.yml)) and attaches it to
the latest [release](../../releases).

## Build

Requirements: Node 20+, JDK 21+, Android SDK (platform 37, build-tools 36) and NDK 28.

```sh
npm ci
npm run build -- dev apk     # debug APK
npm run build -- prod apk    # release APK
```

The APK is written to `platforms/android/app/build/outputs/apk/`. `npm test` runs the
unit tests and `npx biome check src tests` checks formatting.

## Code map

| Path | What it holds |
| --- | --- |
| `src/agent/` | Agent loop, tools, provider adapters, workspace paths |
| `src/git/`, `src/sidebarApps/git/` | Source control |
| `cloud/` | Kite Cloud server and its admin page |
| `src/ai/` | Providers, BYOK config, streaming client, agent panel, composer, timeline |
| `src/builtins/` | Built-in extension loader and the extensions |
| `src/sidebarApps/extensions/` | Extensions panel (built-in, store, installed) |
| `src/lib/extensionStore.js` | Registry download, GitHub release resolution, install |
| `src/pages/welcome/` | Home screen |
| `src/styles/kite.scss`, `src/theme/` | Kite design and themes |
| `src/lib/brand.js` | Product name, repository and registry links |
| `platforms/android/` | Native Android app, terminal service and proot |

## License and credits

Kite is released under the MIT License. It is based on
[Acode](https://github.com/Acode-Foundation/Acode) by Foxbiz Software Pvt. Ltd. and
contributors (MIT). The upstream readme and history are kept in `docs/`.
