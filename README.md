# CodeNova

<p align="center">
  <img src="res/brand/nova-logo.svg" width="96" alt="CodeNova logo">
</p>

**An AI agent code editor for Android, with a real Linux terminal.**

Describe what you want to build. The CodeNova agent plans it, creates and edits
the files, runs commands in Alpine Linux and shows every step so you stay in
control. Bring your own API key; nothing is charged by CodeNova.

## Features

### Agent
- Tool-calling agent, not just chat: lists, reads, searches, writes and edits files,
  opens them in the editor, runs commands in Alpine and starts dev servers in a terminal tab.
- Three permission levels: **Ask first**, **Auto-edit**, **Full auto**. Approvals
  show the exact command with Deny / Always / Allow. Paths cannot leave the workspace.
- Installs the Alpine terminal automatically the first time a command needs it.
- **Ask** mode for quick questions about the open file or selection, plus code actions:
  explain, review, write tests, refactor, fix, document, convert language, commit message.

### Bring your own key
OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Ollama
and any OpenAI-compatible server. Keys are stored only on the device, never in
settings files or backups. **CodeNova Cloud** (subscription) is coming soon.

### Editor
- CodeMirror 6 editor with LSP, multi-cursor, search across files, SFTP/FTP and a web preview.
- Home screen with the same composer as the agent panel: type a task and it starts.
- Nova Dark and Nova Light design with matching editor and terminal themes, plus 10 more themes.

### Extensions
- **20+ built-in extensions**, switchable from the Extensions panel: snippets,
  scratchpad, TODO tree, bookmarks, markdown outline, regex tester, JSON/Base64/URL/hash
  tools, UUID/lorem/password/date/colour generators, Alpine package presets, project
  runner and git quick actions.
- **Extension store** backed by [`extensions/registry.json`](extensions/README.md) in this repository.
- Install any extension from GitHub (`owner/repo`), a `.zip` link or a file on the device.

### Terminal
Alpine Linux on proot with `apk`, a shared `/public` folder and storage access.

## Download

Every push to `main` builds an APK with GitHub Actions
([`.github/workflows/codenova-apk.yml`](.github/workflows/codenova-apk.yml)) and attaches it to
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
| `src/ai/` | Providers, BYOK config, streaming client, agent panel, composer, timeline |
| `src/builtins/` | Built-in extension loader and the extensions |
| `src/sidebarApps/extensions/` | Extensions panel (built-in, store, installed) |
| `src/lib/extensionStore.js` | Registry download, GitHub release resolution, install |
| `src/pages/welcome/` | Home screen |
| `src/styles/nova.scss`, `src/theme/` | Nova design and themes |
| `src/lib/brand.js` | Product name, repository and registry links |
| `platforms/android/` | Native Android app, terminal service and proot |

## License and credits

CodeNova is released under the MIT License. It is based on
[Acode](https://github.com/Acode-Foundation/Acode) by Foxbiz Software Pvt. Ltd. and
contributors (MIT). The upstream readme and history are kept in `docs/`.
