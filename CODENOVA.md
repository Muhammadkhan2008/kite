# CodeNova — AI fork of Acode

CodeNova is based on [Acode](https://github.com/Acode-Foundation/Acode) (MIT, v1.13.11).
It keeps everything from Acode (CodeMirror 6 editor, LSP, Alpine Linux terminal on
proot, plugin marketplace, SFTP) and adds the features below.

## AI Assistant — bring your own key (BYOK)

- Sidebar chat that streams replies, with your open file or selection sent as context.
- Code blocks in replies have **Copy** and **Insert at cursor** buttons.
- Commands: `AI: Explain / Review / Write tests`, `AI: Refactor / Fix / Optimize /
  Document / Add types` (replace selection, insert below, copy or open in chat),
  `AI: Generate code at cursor`, `AI: Convert language`, `AI: Commit message`.
- Providers: OpenAI, Anthropic Claude, Google Gemini, OpenRouter, Groq, Mistral,
  DeepSeek, xAI, Ollama (local/LAN) and any OpenAI-compatible endpoint.
- Keys are stored only on the device (localStorage), never in `settings.json`
  or in backups.
- Settings › AI Assistant: provider, key, model (presets or custom id), endpoint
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

## Welcome screen

Feature cards (AI, Alpine terminal, extensions, themes), quick theme chips and the
AI Cloud banner, followed by Acode's existing get-started actions.

## Code map

- `src/ai/` — providers, BYOK config, streaming client, chat panel, code actions
- `src/builtins/` — built-in extension loader, editor helpers, terminal runner, extensions
- `src/settings/aiSettings.js`, `src/pages/cloudPlans/`, `src/pages/builtinExtensions/`
- `src/lib/brand.js` — app name and tagline shown in the UI

## Rebranding notes

The UI name comes from `src/lib/brand.js` and `displayName` in `package.json`.
The Android package id is still `com.foxdebug.acode`. Change `androidPackageId`
before you publish, so the app does not clash with Acode on devices and stores.
Also replace the Acode logo and icons, which are Acode's branding.
