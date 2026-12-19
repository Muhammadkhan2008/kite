# Change Log

## v1.1.0

### New name and look
- CodeNova is now **Kite**. New kite logo, launcher icon, splash and notification icon.
- New default theme: slate with a coral accent, in dark and light, with matching editor and terminal colours.
- Compact command menus with icons, a cleaner Files panel and colour-coded icons for built-in extensions.

### Agent CLIs
- Install **Codex CLI**, **Claude Code**, **OpenCode** or **Gemini CLI** from Extensions → Agent CLIs. They install in the background in Alpine; no terminal needed.
- Each installed CLI gets its own chat in the sidebar. Messages run in the open folder and the replies stream back. Your own provider key is used and never shown in the process list.

### Extensions
- The store now lists 30 extensions: 14 Kite themes and tools that ship with the app and install offline, plus 16 community extensions that work with the new editor.

### Profile and help
- Profile button at the bottom of the sidebar: name, plan, connected AI providers and quick links.
- Help works offline: a user guide, FAQs and a bug report you can share from any app.
- Release notes are bundled with the app.

### Under the hood
- Release builds are no longer minified, so plugins and the native bridge always find what they look up.
- Every remaining Acode reference in the interface, notifications, terminal and Android code was replaced.

## v1.0.0

The first release of Kite, an AI agent code editor for Android with a real Linux terminal.

### Agent
- An AI agent that plans the work, creates and edits files in the open folder, searches the project and runs commands in the Alpine terminal.
- Three permission levels: **Ask first**, **Auto-edit** and **Full auto**. Every file change and command shows as a card you can expand.
- Bring your own key: Anthropic, OpenAI, Google, OpenRouter, Groq, DeepSeek, Mistral, xAI or any OpenAI-compatible server. Keys stay on the device.
- Ask mode for quick questions about the open file or selection.
- The terminal is installed automatically the first time the agent needs it.

### Editor
- Home screen with a composer: describe what to build and the agent starts.
- Kite Dark and Kite Light themes, with a matching terminal theme.
- 20+ built-in extensions: encoders, generators, snippets, scratchpad, TODO finder, markdown outline, terminal tools and more.
- Extension store that installs extensions from GitHub or any `.zip` link.
- FAQs ship with the app and work offline.

### Terminal
- Alpine Linux in proot, with `apk` packages, shared `/public` folder and storage access.

Kite is based on [Acode](https://github.com/Acode-Foundation/Acode) (MIT License). Its earlier history is in `docs/upstream-acode-CHANGELOG.md`.
