/**
 * Kite's FAQs. They ship with the app, so the page works offline and
 * never depends on a server.
 */
export default [
	{
		q: "How do I connect an AI model?",
		a: "Open **Settings → AI** and pick a provider (Anthropic, OpenAI, Google, OpenRouter, Groq, DeepSeek or any OpenAI-compatible server). Paste your own API key. Keys are stored only on this device and are never sent anywhere except the provider you chose.",
	},
	{
		q: "What can the agent do?",
		a: "The agent reads and writes files in the open folder, searches your project, opens files in the editor and runs commands in the Alpine Linux terminal. Choose how much it may do without asking in the composer: **Ask first**, **Auto-edit** or **Full auto**.",
	},
	{
		q: "The agent says a command failed with exit code 127",
		a: "Exit code 127 means the program is not installed in Alpine. Ask the agent to install it, or run `apk add <package>` yourself, for example `apk add python3 py3-pip` or `apk add nodejs npm`.",
	},
	{
		q: "npm install fails in my project",
		a: "Android's shared storage has no links and runs no programs, and npm needs both. Type `kite-home` in the project's folder: it copies the project to Kite's own storage, where npm works, and opens it. The agent offers the same.",
	},
	{
		q: "How do I set up the terminal?",
		a: "Open a terminal from the sidebar or with the **New terminal** command. The first start downloads a small Alpine Linux system (about 10 MB). After that it works offline. Install tools with `apk add`.",
	},
	{
		q: "Where are my projects in the terminal?",
		a: "Folders you open from internal storage are reachable in the terminal under `/sdcard`. The terminal home folder is shared with the app at `/public`.",
	},
	{
		q: "How do I preview a web page?",
		a: "Open an HTML file and press **Run** (the play button), or start a server in the terminal, for example `python3 -m http.server 8080`, and open `http://localhost:8080`.",
	},
	{
		q: "How do I install an extension?",
		a: "Open the **Extensions** panel in the sidebar. Built-in extensions can be turned on and off. To add one from GitHub, tap **Install from GitHub or URL** and paste a repository like `owner/repo` or a link to a `.zip`.",
	},
	{
		q: "What is Kite Cloud?",
		a: "A way to use the agent without your own API key. Open Settings › AI Agent › Kite Cloud and sign in. The page shows your plan, today's use and when it resets. While the service is paused or being set up it says so, and your own API key keeps working. No payment is collected.",
	},
	{
		q: "How do I change the theme?",
		a: "Open **Settings → Themes**, or use the theme chips on the Home screen. Kite Dark and Kite Light are the defaults, and more editor themes are built in.",
	},
	{
		q: "How do I report a bug?",
		a: "Open **Settings → Help → Report a bug**. Include the steps to reproduce it and, if you can, the log from **Settings → Help → View log**.",
	},
];
