import { htmlToText, readSearchPage } from "./webText";

const MAX_TEXT = 12000;
const PREVIEW_WAIT = 4000;

/**
 * The agent's lightweight browser: search the web, read a page as text, and
 * load a page (usually its own preview) to see what renders and what fails.
 * Requests go through the app's native HTTP client, so there is no CORS
 * wall; previews run in a sandboxed frame that cannot reach Kite's storage.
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
		title: (args) => `Read ${args.url}`,
		run: readUrl,
	},
	{
		name: "preview_page",
		description:
			"Open a page (e.g. your dev server http://127.0.0.1:5173) in a hidden sandboxed browser, run its scripts, and report the title, visible text, console errors and failed files. Use it after changing a web app to check it really works. show=true also opens it for the user.",
		risk: "read",
		parameters: {
			type: "object",
			properties: {
				url: { type: "string", description: "Page URL" },
				show: {
					type: "boolean",
					description: "Also open it in Kite's browser for the user",
				},
			},
			required: ["url"],
		},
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

async function readUrl(args, { signal }) {
	const url = checkedUrl(args.url);
	const page = await httpGet(url, signal);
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

async function previewPage(args, { signal }) {
	const url = checkedUrl(args.url);
	if (args.show) {
		const { default: browser } = await import("native/browser");
		browser.open(url);
	}
	const page = await httpGet(url, signal);
	if (page.status >= 400)
		return `HTTP ${page.status} for ${url}. Is the server running?`;
	const report = await runInSandbox(page.text, url, signal);
	const lines = [
		`${url} (HTTP ${page.status})`,
		`Title: ${report.title || "(none)"}`,
		report.errors.length
			? `Errors (${report.errors.length}):\n${report.errors.slice(0, 20).join("\n")}`
			: "Errors: none",
		report.failed.length
			? `Files that failed to load:\n${report.failed.slice(0, 20).join("\n")}`
			: "",
		`Visible text:\n${(report.text || "(nothing visible)").slice(0, 4000)}`,
		args.show ? "Opened for the user too." : "",
	];
	return lines.filter(Boolean).join("\n\n");
}

/**
 * Renders HTML in a sandboxed iframe (scripts on, no same-origin: it cannot
 * read Kite's storage or keys) and collects what happened.
 */
function runInSandbox(html, baseUrl, signal) {
	return new Promise((resolve) => {
		const id = `kite-preview-${Date.now()}`;
		const report = { title: "", text: "", errors: [], failed: [] };
		const frame = document.createElement("iframe");
		frame.setAttribute("sandbox", "allow-scripts");
		frame.style.cssText =
			"position:fixed;left:-10000px;top:0;width:390px;height:800px;border:0;visibility:hidden";
		const onMessage = (event) => {
			if (event.source !== frame.contentWindow || event.data?.id !== id) return;
			const { kind, value } = event.data;
			if (kind === "error") report.errors.push(String(value).slice(0, 300));
			if (kind === "failed") report.failed.push(String(value).slice(0, 300));
			if (kind === "done") Object.assign(report, value);
		};
		const finish = () => {
			window.removeEventListener("message", onMessage);
			frame.remove();
			resolve(report);
		};
		window.addEventListener("message", onMessage);
		signal?.addEventListener("abort", finish, { once: true });
		frame.srcdoc = instrument(html, baseUrl, id);
		document.body.append(frame);
		setTimeout(() => {
			try {
				frame.contentWindow?.postMessage({ id, kind: "collect" }, "*");
			} catch {}
			setTimeout(finish, 400);
		}, PREVIEW_WAIT);
	});
}

/** Adds a <base> and a reporter script that runs before the page's own. */
function instrument(html, baseUrl, id) {
	const reporter = `<base href="${baseUrl.replace(/"/g, "&quot;")}"><script>(function(){
var id=${JSON.stringify(id)},send=function(k,v){parent.postMessage({id:id,kind:k,value:v},"*")};
var ce=console.error;console.error=function(){send("error",[].map.call(arguments,String).join(" "));return ce.apply(console,arguments)};
addEventListener("error",function(e){var t=e.target;if(t&&t!==window&&(t.src||t.href))send("failed",(t.tagName||"")+" "+(t.src||t.href));else send("error",(e.message||"Error")+(e.lineno?" (line "+e.lineno+")":""))},true);
addEventListener("unhandledrejection",function(e){send("error","Unhandled promise: "+(e.reason&&e.reason.message||e.reason))});
addEventListener("message",function(e){if(!e.data||e.data.id!==id||e.data.kind!=="collect")return;send("done",{title:document.title,text:(document.body&&document.body.innerText||"").replace(/\\n{3,}/g,"\\n\\n").trim()})});
})();</script>`;
	return /<head[^>]*>/i.test(html)
		? html.replace(/<head[^>]*>/i, (head) => head + reporter)
		: reporter + html;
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
async function httpGet(url, signal) {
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
