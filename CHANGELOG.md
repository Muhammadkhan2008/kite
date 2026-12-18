# Change Log

## v1.0.0

The first release of CodeNova, an AI agent code editor for Android with a real Linux terminal.

### Agent
- An AI agent that plans the work, creates and edits files in the open folder, searches the project and runs commands in the Alpine terminal.
- Three permission levels: **Ask first**, **Auto-edit** and **Full auto**. Every file change and command shows as a card you can expand.
- Bring your own key: Anthropic, OpenAI, Google, OpenRouter, Groq, DeepSeek, Mistral, xAI or any OpenAI-compatible server. Keys stay on the device.
- Ask mode for quick questions about the open file or selection.
- The terminal is installed automatically the first time the agent needs it.

### Editor
- Home screen with a composer: describe what to build and the agent starts.
- Nova Dark and Nova Light themes, with a matching terminal theme.
- 20+ built-in extensions: encoders, generators, snippets, scratchpad, TODO finder, markdown outline, terminal tools and more.
- Extension store that installs extensions from GitHub or any `.zip` link.
- FAQs ship with the app and work offline.

### Terminal
- Alpine Linux in proot, with `apk` packages, shared `/public` folder and storage access.

CodeNova is based on [Acode](https://github.com/Acode-Foundation/Acode) (MIT License). Its earlier history is in `docs/upstream-acode-CHANGELOG.md`.
