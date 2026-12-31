/**
 * Kite's user guide. It ships with the app, so it works offline.
 */
export default [
	{
		q: "Getting started",
		a: `1. **Open a folder.** Tap **Open folder** on Home or in the Files panel. Pick a folder on your device, or use the terminal home at \`/public\`.
2. **Add an AI key.** Open **Settings › AI Agent**, choose a provider and paste your API key.
3. **Ask the agent.** Type what you want on Home, for example *"Make a Flask todo app"*, and send.
4. **Run it.** The agent runs commands in the Alpine terminal. You can also open a terminal yourself from the sidebar.`,
	},
	{
		q: "The AI agent",
		a: `The agent can read and search your project, create and edit files, open files in the editor and run shell commands in Alpine Linux.

**Permission modes** (in the composer):
- **Plan first**: the agent only reads, and answers with a plan. Nothing changes until you tap **Build it**; then it goes on in Auto-edit.
- **Ask first**: every edit and command waits for your approval.
- **Auto-edit**: file edits are applied, commands and outside tools still ask.
- **Full auto**: the agent works on its own. Use it only in folders you trust.

Unless it is in Full auto, the agent also asks before it opens a web address that it put together itself. Such an address could carry a key out of your project.

Tap a tool card to see the full diff or command output. Press **Stop** to end a run at any time. Your last 50 chats stay on the phone; open them with the clock button.

**Ask** only answers and changes nothing. When its answer has code, tap **Apply with agent** under it: the agent puts the code into the right files.

**While it works:** you can leave Kite. The agent goes on, and asks and reports with notifications. What you send in the meantime is read after the running step.

**Name files:** type \`@\` in a message and pick a file or folder of the project.

**Commands:** type \`/\` at the start of a message, for example \`/review\` or \`/tests src/cart.js\`. A project can bring its own: \`.kite/commands/deploy.md\` becomes \`/deploy\`, and \`$ARGUMENTS\` in it stands for what you type after the name. The commands in \`.claude/commands\`, \`.cursor/commands\` and \`.github/prompts\` work too.

**Go back:** the pencil on one of your messages takes the chat back to before it, and the files too if you want.

**Project rules:** write how the agent should work in \`AGENTS.md\` in the project's folder. \`CLAUDE.md\` and Cursor's rules are read too.`,
	},
	{
		q: "Edit with AI",
		a: `Select code, tap **Edit with AI** in the menu of the selection (or press **Alt-K**) and say what should change. Kite shows the difference first: **Use it** takes it, or write what is still missing. One **Undo** takes it all back.`,
	},
	{
		q: "AI Tab: suggestions while you type",
		a: `Turn it on in **Settings › AI Agent › AI Tab**. The AI then suggests the next lines in grey at the cursor. **Tab** or a tap on the grey text takes them; go on typing and they go away.

Every pause in typing asks your provider, so pick a small, fast model there. Files with secrets, such as \`.env\`, are never sent.`,
	},
	{
		q: "Outside tools (MCP)",
		a: `The agent can use tools of other services through the Model Context Protocol. Open **Settings › AI Agent › Outside tools (MCP)** and add a server:

- **At an address**, for example \`https://example.com/mcp\`, with a token if it needs one.
- **A program in the terminal**, for example \`npx -y @modelcontextprotocol/server-memory\`. Install Node.js first: \`apk add nodejs npm\`.
- **Paste a configuration**: the \`mcpServers\` part you have from Cursor or Claude.

Kite shows at once which tools it offers. Add only servers you trust: a program can use your files, and a server sees what the agent sends it.`,
	},
	{
		q: "AI providers and keys",
		a: `Supported: Anthropic, OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI and any OpenAI-compatible server (for example a local Ollama).

Keys are saved only on this device. They are not stored in settings backups and are sent only to the provider you chose. Kite does not charge for anything; your provider bills you directly. **Kite Cloud** lets you use the agent without a key: sign in under Settings › AI Agent › Kite Cloud.`,
	},
	{
		q: "Claude Code, Codex and other agents",
		a: `Install one from **Extensions** in the sidebar, or yourself in the terminal. It is connected to Kite before its first start. If not, type \`kite connect\`.

A connected agent can open files and projects in Kite, read the problems, run commands in a terminal you see, start servers and show the preview. It also works in the services you connected (Supabase, GitHub and others; Kite asks once for each) and knows your skills. Just ask: *"create a browser game and open it here"* or *"make a table for orders in Supabase"*. Kite itself, its settings and your keys are closed to it.

**From Termux:** turn on **Allow Termux and other apps** in the same settings, tap **Command for Termux** and paste it into Termux once. Keep projects in shared storage (\`~/storage/shared\`): Android does not let Kite open Termux's private folder. Kite asks before each command that comes from another app.`,
	},
	{
		q: "Alpine Linux terminal",
		a: `The first start downloads a small Alpine system (about 10 MB). After that it works offline.

- \`apk add python3 nodejs npm git\` installs tools
- \`apk search <name>\` finds packages
- \`kite <file|folder>\` opens it in the editor, \`kite help\` lists the rest
- Your device storage is at \`/sdcard\`; the app's home folder is \`/public\`

Terminals keep running in the background. Use the notification to stop them or keep the device awake for long builds.`,
	},
	{
		q: "Make an Android app (APK) on the phone",
		a: `Open **Run** and tap **Android app (APK)**, or use the terminal:

- \`kite-apk new web my-app\` starts an app made of HTML, CSS and JavaScript; \`java\` and \`kotlin\` work too
- \`kite-apk build my-app\` makes the APK, \`kite-apk install my-app\` also opens Android's installer

The first time it asks to download Java and Google's Android parts (about 240 MB). Any folder with an \`index.html\` can become an app; its name, icon, version and permissions are in \`kite-app.json\`.

It builds with Android's own classes and the .jar files in \`libs/\`. Projects that need Gradle libraries such as androidx still need Android Studio, and so does an upload to the Play Store (AAB).

The app is signed with your own key in \`~/.kite-apk\`. **Keep a copy of that folder**: without it you cannot update an app that is already installed.`,
	},
	{
		q: "Extensions and themes",
		a: `Open **Extensions** in the sidebar.

- **Built-in**: 25 extensions that ship with Kite. Turn each on or off.
- **Store**: themes and tools you can install with one tap.
- **+** button: install from a GitHub repository (\`owner/repo\`), a link to a \`.zip\`, or a zip file on your device.

Change the app theme in **Settings → Themes**. Kite and Kite Light are the defaults.`,
	},
	{
		q: "Editing code",
		a: `- **Command palette**: the ⌘ button or \`Ctrl+Shift+P\`
- **Find / replace**: \`Ctrl+F\` / \`Ctrl+H\`
- **Search in files**: the search panel in the sidebar
- **Go to line**: \`Ctrl+G\`
- **Save**: \`Ctrl+S\`, or turn on auto-save in **Settings → Editor**
- **Format**: long-press in the editor and pick **Format**

Language servers give completion and diagnostics for JavaScript, TypeScript, HTML, CSS and JSON out of the box.`,
	},
	{
		q: "Preview and run",
		a: `Open an HTML or Markdown file and press **Run** (▶). For servers, start one in the terminal, for example \`python3 -m http.server 8080\` or \`npm run dev\`, then open \`http://localhost:8080\` in the preview.

If a page you run from Kite has an error, it shows on the **Problems** page: tap it to open the line, or tap **Fix with agent**.`,
	},
	{
		q: "Git, SFTP and FTP",
		a: `**Clone repository** on Home copies a project from GitHub or another server into Kite's folder and opens it.

**Source control** in the sidebar shows what changed: tap a file to see it, stage or discard parts, commit, pull and push. After a pull with conflicts, tap a file under **Conflicts** and choose **Current**, **Incoming** or **Both** over each one. Save it, tap the check mark, then commit.

Git also works in the terminal: \`apk add git\`, then \`git clone\`, \`git commit\` and \`git push\` as usual. Use a personal access token as the password for HTTPS remotes.

To edit files on a server, open the Files panel, tap **+** and choose **Add SFTP** or **Add FTP**.`,
	},
	{
		q: "Backup and restore",
		a: `**Settings → Backup** saves your settings, keybindings and installed extensions to a file. API keys are never included. Restore the file on any device to get the same setup.`,
	},
	{
		q: "Reporting a problem",
		a: `Go to **Settings → Help → Report a bug**. Describe what happened, keep **device info** and **recent log** switched on, and tap **Share report** to send it from the app of your choice, or **Copy** it.`,
	},
];
