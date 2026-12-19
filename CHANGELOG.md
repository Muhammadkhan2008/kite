# Change Log

## v1.2.0

### Install anything in the terminal
- Type a missing command and Kite offers to install it: press Enter and it runs `apk add`, then runs your command.
- New `kite-install <name>`: finds the right Alpine package by command or package name.
- `sudo` works in install scripts, and `pip install` works without the "externally managed" error. Glibc programs can run after installing gcompat from Dev Tools.
- Tools installed by pip, npm, go, cargo, bun and deno are on the PATH.

### Dev Tools
- A new page (Welcome → Toolkit, Profile, or the command palette) with one-tap setup for:
  - **GitHub CLI:** sign in with a token, clone, list repos, set your git name and email.
  - **Docker CLI:** install, log in to Docker Hub, and run Docker on your VPS over SSH.
  - **Ollama:** install, start, download a model and use it as Kite's AI.
  - **VPS & SSH:** save servers, connect, make an SSH key and copy it to a server.
  - **Tokens:** GitHub, Docker Hub, Hugging Face and npm tokens stay on this device and never appear in the terminal.

### Fixes from screen recordings
- No more "keybinding conflict" toast after the update.
- Model picker with search and a free-models filter; tap the model name under the chat box to change it.
- Agent and Ask chats are separate, and errors show a button to fix them (choose another model, open AI settings).
- Rate limits wait and retry once. Empty replies show a clear error.
- Slimmer scrollbars, a shorter terminal welcome, friendly names in Running processes, and an "Add API key" button for agent CLIs.

## v1.1.1

- **Run any file:** the Run button now shows for Python, C, C++, Java, Go, Rust, Node, Ruby, PHP, Lua, shell and more. It saves the file and runs it in the terminal, installing the language with apk the first time.
- **Terminal panel:** a VS Code style terminal docked under the editor. Open it from the terminal button in the header, the welcome screen or Ctrl+`. Drag its top edge to resize.
- **Phone storage in the terminal:** Kite asks for "All files access" so Python and other tools can read files in /sdcard (fixes "Permission denied").
- **Agent errors explained:** a model without tool support now says so and tells you what to pick. On OpenRouter the model list shows only models that support tools, free ones first. When credit is low, Kite retries with fewer tokens.
- The in-app browser shows the Kite logo.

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
- Every remaining old-brand reference in the interface, notifications, terminal and Android code was replaced.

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

