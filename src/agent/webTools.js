import openSite, { isLoopback } from "vm/site";
import visit from "./localPages";
import checkPage from "./pageCheck";
import { htmlToText, readSearchPage } from "./webText";

const MAX_TEXT = 12000;
const MAX_LINES = 40;
const LOCALHOST_NOTE =
	"The page itself asks localhost for something. In a visitor's browser that is the visitor's own device, so it fails for everybody. Use addresses without a host (/api/...) and let the web server pass them on.";

/**
 * The agent's lightweight browser: search the web, read a page as text, and
 * use a page (usually its own preview) to see what works and what fails.
 * Requests go through the app's native HTTP client, so there is no CORS
 * wall; previews run in a view of their own that cannot reach Kite's storage.
 * @type {import("./tools").AgentTool[]}
 */
export default [
	{
		name: "web_search",
		description:
			"Search the web (DuckDuckGo). Returns titles, URLs and snippets. Use it for docs, error messages and library versions; then read_url the best result.",
		risk: "read",
		parameters: {
			type: "object",
			properties: { query: { type: "string", description: "Search terms" } },
			required: ["query"],
		},
		title: (args) => `Search web: ${args.query}`,
		run: webSearch,
	},
	{
		name: "read_url",
		description:
			"Read a web page or a local server page as plain text (links kept). Long pages come in parts: pass the offset it gives to continue.",
		risk: "read",
		parameters: {
			type: "object",
			properties: {
				url: { type: "string", description: "http(s) URL" },
				offset: {
					type: "number",
					description: "Character offset to continue from",
				},
			},
			required: ["url"],
		},
		isWeb: true,
		title: (args) => `Read ${args.url}`,
		run: readUrl,
	},
	{
		name: "preview_page",
		description:
			"Open a page (e.g. your dev server http://127.0.0.1:5173, never the Wi-Fi address it prints) in a hidden browser and report the title, visible text, buttons and fields, console errors, failed files, and a picture of how it looks. With steps it uses the page like a person first: click buttons, type in fields, press keys, scroll, read a result. Use it after changing a web app or game to check that it works and looks good, on a phone and with screen=desktop. show=true also opens it for the user.",
		risk: "read",
		parameters: {
			type: "object",
			properties: {
				url: { type: "string", description: "Page URL" },
				steps: {
					type: "array",
					description:
						'What to do on the page, in order (local pages only), e.g. [{"action":"type","target":"Task","text":"Milk"},{"action":"click","target":"Add"},{"action":"read","target":"#list"}]',
					items: {
						type: "object",
						properties: {
							action: {
								type: "string",
								enum: ["click", "type", "press", "read", "scroll", "wait"],
							},
							target: {
								type: "string",
								description:
									"Text of the button or field, or a CSS selector. For scroll also top or bottom; without it one screen further",
							},
							text: {
								type: "string",
								description:
									"Text to type, key to press (Enter, ArrowLeft, a) or ms to wait",
							},
						},
						required: ["action"],
					},
				},
				screen: {
					type: "string",
					enum: ["phone", "desktop"],
					description:
						"How wide the window is: this phone (default) or 1280 pixels",
				},
				show: {
					type: "boolean",
					description: "Also open it in Kite's browser for the user",
				},
			},
			required: ["url"],
		},
		isWeb: true,
		title: (args) => `Preview ${args.url}`,
		run: previewPage,
	},
];

async function webSearch(args, { signal }) {
	const query = String(args.query || "").trim();
	if (!query) throw new Error("Give a search query");
	const html = await httpGet(
		`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
		signal,
	);
	// A failed search is not an empty search: say which one it was, so the
	// model does not conclude that nothing exists.
	if (html.status === 429) {
		throw new Error(
			'Web search is rate-limited right now (HTTP 429). This is not a "no results" answer. Wait, or read a known docs URL with read_url.',
		);
	}
	if (html.status >= 400) {
		throw new Error(
			`The search service failed (HTTP ${html.status}). This is not a "no results" answer. Try again later, or read a known docs URL with read_url.`,
		);
	}
	const page = readSearchPage(html.text);
	if (page.state === "unknown") {
		throw new Error(
			'The search service returned a page Kite could not read (maybe a captcha or an error page). This is not a "no results" answer.',
		);
	}
	if (page.state === "empty") return `No results for "${query}".`;
	return page.results
		.slice(0, 8)
		.map(
			(item, i) =>
				`${i + 1}. ${item.title}\n   ${item.url}\n   ${item.snippet}`,
		)
		.join("\n");
}

async function readUrl(args, { workspace, signal }) {
	const { url, answer: page } = await visit(
		checkedUrl(args.url),
		workspace?.vm,
		(address) => httpGet(address, signal),
	);
	if (page.status >= 400) return `HTTP ${page.status} for ${url}`;
	const text =
		/html/i.test(page.type) || /^\s*</.test(page.text)
			? htmlToText(page.text, url)
			: page.text;
	const offset = Math.max(0, Number(args.offset) || 0);
	const part = text.slice(offset, offset + MAX_TEXT);
	const more =
		offset + MAX_TEXT < text.length
			? `\n\n[${text.length - offset - MAX_TEXT} more characters: read_url with offset ${offset + MAX_TEXT}]`
			: "";
	return `${url} (HTTP ${page.status})\n\n${part || "(empty page)"}${more}`;
}

async function previewPage(args, { workspace, signal }) {
	const vm = workspace?.vm;
	const isDesktop = args.screen === "desktop";
	const {
		url,
		tunnel,
		answer: report,
	} = await visit(checkedUrl(args.url), vm, (address) =>
		checkPage(address, [].concat(args.steps || []), signal, isDesktop),
	);
	if (args.show) await show(url, vm);
	const part = (title, list) =>
		list.length &&
		`${title} (${list.length}):\n${list.slice(0, MAX_LINES).join("\n")}`;
	const lines = [
		`${url} (HTTP ${report.status || 200})`,
		`Title: ${report.title || "(none)"}`,
		part("Steps", report.steps),
		part("Errors", report.errors) || "Errors: none",
		part("Files that failed to load", report.failed),
		part("Dialogs, answered with OK", report.dialogs),
		part("Buttons and fields", report.controls),
		`Visible text:\n${(report.text || "(nothing visible)").slice(0, 4000)}`,
		vm && callsLocalhost(report) && LOCALHOST_NOTE,
		args.show && "Opened for the user too.",
		report.picture &&
			`The picture shows ${isDesktop ? "a window 1280 pixels wide" : "the phone's screen"} at the end.${report.unseen ? " Videos and frames stay empty in it." : ""}`,
	];
	let text = lines.filter(Boolean).join("\n\n");
	// The model knows the port of the VM, not the one that stands for it here.
	if (tunnel) text = text.replaceAll(tunnel, new URL(url).host);
	return report.picture ? { text, images: [report.picture] } : text;
}

async function show(url, vm) {
	if (isLoopback(url)) return openSite(vm, url);
	const { default: browser } = await import("native/browser");
	browser.open(url);
}

/** Its own address is left out of these lists. */
function callsLocalhost({ errors, failed, asked = [] }) {
	return /https?:\/\/(localhost|127\.0\.0\.1)\b/.test(
		[...errors, ...failed, ...asked].join("\n"),
	);
}

function checkedUrl(value) {
	let url;
	try {
		url = new URL(String(value || ""));
	} catch {
		throw new Error(`Not a URL: ${value}`);
	}
	if (!/^https?:$/.test(url.protocol))
		throw new Error("Only http and https URLs");
	return url.href;
}

/**
 * GET through the native HTTP client when present (no CORS), else fetch.
 * @returns {Promise<{status: number, type: string, text: string}>}
 */
export async function httpGet(url, signal) {
	const native = globalThis.Bridge?.http?.sendRequest;
	if (native) {
		const response = await new Promise((resolve, reject) => {
			globalThis.Bridge.http.sendRequest(
				url,
				{
					method: "get",
					responseType: "text",
					timeout: 30,
					headers: { "User-Agent": "Mozilla/5.0 (Android) Kite" },
				},
				resolve,
				(error) =>
					error?.status
						? resolve(error)
						: reject(new Error(error?.error || "Network error")),
			);
		});
		if (signal?.aborted)
			throw Object.assign(new Error("Stopped"), { name: "AbortError" });
		if (!response) throw new Error(`No answer from ${url}`);
		const headers = response.headers || {};
		const type = headers["content-type"] || headers["Content-Type"] || "";
		return {
			status: response.status,
			type,
			text: String(response.data ?? response.error ?? ""),
		};
	}
	const response = await fetch(url, { signal });
	return {
		status: response.status,
		type: response.headers.get("content-type") || "",
		text: await response.text(),
	};
}
