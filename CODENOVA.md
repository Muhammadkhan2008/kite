# CodeNova — AI fork of Acode

CodeNova is based on [Acode](https://github.com/Acode-Foundation/Acode) (MIT, v1.13.11).
It keeps everything from Acode (CodeMirror 6 editor, LSP, Alpine Linux terminal on
proot, plugin marketplace, SFTP) and adds the features below.

## AI Agent — creates files and runs Alpine commands

The sidebar **AI Agent** (wand icon) is a real tool-calling agent, not just a chat.
It works in the open folder, or in `/public` when no folder is open.

| Tool | What it does | Asks first? (default mode) |
| --- | --- | --- |
| `list_files`, `read_file`, `search_text`, `get_editor_state`, `open_file` | Read the project and editor | No |
| `write_file`, `edit_file` | Create or edit files; open files are edited through the editor | No |
| `run_command` | Runs a shell command in Alpine (proot) and returns the output and exit code | Yes |
| `start_in_terminal` | Starts a long-running command (dev server) in a terminal tab | Yes |
| `delete_path` | Deletes a file or folder | Yes |

- Permission modes (Settings › AI Agent, or the pill in the panel): *Ask before every
  change*, *Edit files freely, ask before commands* (default), *Full auto*.
- Each tool call is shown as a card with its result. Approval cards offer Deny /
  Always / Allow. Paths cannot escape the workspace.
- Works with OpenAI-compatible, Anthropic and Gemini tool-calling formats.
- *Ask* mode in the same panel is the plain streaming chat.
- Command palette: `AI: Agent task…`.

## AI providers — bring your own key (BYOK)

- Sidebar chat that streams replies, with your open file or selection sent as context.
- Code blocks in replies have **Copy** and **Insert at cursor** buttons.
- Commands: `AI: Explain / Review / Write tests`, `AI: Refactor / Fix / Optimize /
  Document / Add types` (replace selection, insert below, copy or open in chat),
  `AI: Generate code at cursor`, `AI: Convert language`, `AI: Commit message`.
- Providers: OpenAI, Anthropic Claude, Google Gemini, OpenRouter, Groq, Mistral,
  DeepSeek, xAI, Ollama (local/LAN) and any OpenAI-compatible endpoint.
- Keys are stored only on the device (localStorage), never in `settings.json`
  or in backups.
- Settings › AI Agent: provider, key, model (presets or custom id), endpoint
  URL, temperature, max tokens, system prompt and a connection test.

## AI Cloud — coming soon

Settings › AI Cloud and the welcome screen show the planned subscription tiers
(Cloud Pro, Cloud Team) as **Coming soon**. No payment is collected; "Notify me"
only records the choice on the device.

## 25 built-in extensions

Enabled by default and switchable in Settings › Built-in extensions. All commands
are in the command palette.

| Category | Extensions |
| --- | --- |
| AI | AI Assistant, AI Code Actions |
| Terminal | Alpine Package Manager (`apk` presets), Project Runner (npm/Python/Go/Rust/Make), Git Quick Actions |
| Productivity | Snippet Library (12 templates), Scratchpad |
| Navigation | TODO Tree, Bookmarks, Markdown TOC, Regex Tester |
| Text | Case Converter, Sort Lines, Whitespace & Line Tools, Word Count |
| Encoding | JSON Tools, Base64, URL Encoder, HTML Entities, Hash Generator |
| Generators | UUID, Lorem Ipsum, Password & Secret, Date & Timestamp, Color Tools |

## Themes

10 more free app themes: Dracula, Nord, Catppuccin Mocha, GitHub Dark, Gruvbox,
Tokyo Night, Monokai, Synthwave, GitHub Light, Solarized Light. Each one also sets
a matching editor and terminal theme.

## Nova design

- Graphite base (neutral blacks and greys) with a single orange accent used only
  for focus, running state and approvals. Primary buttons are solid white on dark
  (black on light). No gradients.
- Themes **Nova** (dark) and **Nova Light**; the *System* theme follows the device
  and uses them. Matching **Nova Dark** editor theme and **nova** terminal theme.
- Logo: a graphite tile with a prompt chevron and an orange block cursor
  (`res/brand/nova-logo.svg`, `src/components/novaLogo/`).
- Settings › Interface style switches back to **Classic** (Acode's look).

## Agent panel and Home

Laid out like Claude Code, Codex and VS Code Copilot:

- **Sidebar agent:** Agent / Ask switch, your message in a card, tool steps as a
  quiet thread (`Write portfolio/index.html ✓`), tap a step for details.
  Approval cards show the exact command with Deny / Always / Allow.
- **One composer, used in both places** (`src/ai/composer.js`): prompt box with
  workspace and permission chips, send/stop button and the active model.
- **Home:** "What should we build?" with the same composer, starter ideas, then
  Start (with shortcuts), Toolkit, Theme, the Cloud card and the startup toggle.
  Sending from Home opens the agent in the sidebar and starts the task.

## Fixes over Acode

- `internalFs.listDir` no longer crashes with `fs.createReader is not a function`
  when it gets a file URL (hit by the TypeScript LSP).
- The update checker is off until `brand.releasesRepo` is set, so the fork never
  points users at Acode releases.

## Browser preview (development only)

`dev/browser-preview/serve.sh` builds the app and serves it with a mock Android
bridge (`mockAndroid.js`) at http://localhost:8123, for UI work and screenshots.
It is never bundled into the app. Screenshots: `docs/codenova/`.

## Code map

- `src/agent/` — agent loop, tools, provider adapters, workspace paths
- `src/ai/` — providers, BYOK config, streaming client, agent panel and timeline, code actions
- `src/styles/nova.scss` — Nova interface style
- `src/builtins/` — built-in extension loader, editor helpers, terminal runner, extensions
- `src/settings/aiSettings.js`, `src/pages/cloudPlans/`, `src/pages/builtinExtensions/`
- `src/lib/brand.js` — app name and tagline shown in the UI

## Rebranding notes

The UI name comes from `src/lib/brand.js` and `displayName` in `package.json`.
The Android package id is still `com.foxdebug.acode`. Change `androidPackageId`
before you publish, so the app does not clash with Acode on devices and stores.
Also replace the Acode logo and icons, which are Acode's branding.
