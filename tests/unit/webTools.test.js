// @vitest-environment happy-dom

import { htmlToText, parseSearchResults } from "agent/webText";
import { afterEach, describe, expect, it, vi } from "vitest";

const { checkPage } = vi.hoisted(() => ({ checkPage: vi.fn() }));
vi.mock("agent/pageCheck", () => ({ default: checkPage }));

const { isPortBusy, list } = vi.hoisted(() => ({
	isPortBusy: vi.fn(async () => false),
	list: vi.fn(() => []),
}));
vi.mock("runPanel/servers", () => ({ default: { isPortBusy, list } }));

const { default: webTools } = await import("agent/webTools");
const tool = (name) => webTools.find((item) => item.name === name);

const SEARCH_PAGE = `<html><body>
<div class="result results_links result--ad"><div class="result__body"><h2 class="result__title">
<a class="result__a" href="https://duckduckgo.com/y.js?ad_provider=x">Ad</a></h2></div></div>
<div class="result results_links results_links_deep web-result"><div class="links_main links_deep result__body">
<h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fvitejs.dev%2Fconfig%2Fserver-options&amp;rut=abc">Server Options | <b>Vite</b></a></h2>
<a class="result__snippet" href="//duckduckgo.com/l/?uddg=x">Specify which <b>port</b> the dev server should listen on.</a>
</div></div></body></html>`;

afterEach(() => vi.unstubAllGlobals());

describe("agent web tools", () => {
	it("reads search results and skips ads", () => {
		expect(parseSearchResults(SEARCH_PAGE)).toEqual([
			{
				title: "Server Options | Vite",
				url: "https://vitejs.dev/config/server-options",
				snippet: "Specify which port the dev server should listen on.",
			},
		]);
	});

	it("tells a failed search apart from an empty one", async () => {
		const answer = (status, data) =>
			vi.stubGlobal("Bridge", {
				http: {
					sendRequest: (url, options, ok, fail) =>
						status >= 400
							? fail({ status, error: data })
							: ok({ status, data }),
				},
			});
		const search = () => tool("web_search").run({ query: "vite port" }, {});
		answer(429, "Too Many Requests");
		await expect(search()).rejects.toThrow(/rate-limited.*not a "no results"/);
		answer(503, "Service Unavailable");
		await expect(search()).rejects.toThrow(/HTTP 503.*not a "no results"/);
		answer(
			200,
			"<html><body><form id='challenge-form'>Are you a robot?</form></body></html>",
		);
		await expect(search()).rejects.toThrow(/could not read/);
		answer(
			200,
			"<html><body><div class='results'><div class='no-results'>No results.</div></div></body></html>",
		);
		expect(await search()).toBe('No results for "vite port".');
		answer(200, SEARCH_PAGE);
		const found = await search();
		expect(found).toMatch(/^1\. Server Options \| Vite/);
		expect(found.split("\n")).toHaveLength(3);
	});

	it("turns a page into readable text with links and code", () => {
		const text = htmlToText(
			`<html><head><title>Docs</title><style>.x{}</style></head><body><nav>menu</nav>
			<main><h2>Install</h2><p>Run <code>npm i</code> then see <a href="/guide">the guide</a>.</p>
			<pre>npm run dev\n</pre><ul><li>fast</li></ul><script>alert(1)</script></main></body></html>`,
			"https://example.com/docs/",
		);
		expect(text).toContain("# Docs");
		expect(text).toContain("## Install");
		expect(text).toContain("`npm i`");
		expect(text).toContain("[the guide](https://example.com/guide)");
		expect(text).toContain("```\nnpm run dev\n```");
		expect(text).toContain("- fast");
		expect(text).not.toMatch(/menu|alert/);
	});

	it("finds a dev server that does not answer at the phone's Wi-Fi address", async () => {
		const report = {
			errors: [],
			failed: [],
			text: "Shop",
			steps: [],
			dialogs: [],
			controls: [],
		};
		checkPage.mockImplementation(async (url) => {
			if (url === "http://127.0.0.1:5173/shop") return report;
			throw new Error(`${url} could not be opened (refused).`);
		});
		const preview = (url) => tool("preview_page").run({ url }, {});
		isPortBusy.mockImplementation(async (port) => port === 5173);
		expect(await preview("http://10.58.8.251:5173/shop")).toMatch(
			/^http:\/\/127\.0\.0\.1:5173\/shop \(HTTP 200\)/,
		);
		// Another port: say where servers are, instead of a third guess.
		isPortBusy.mockImplementation(async (port) => port === 5174);
		list.mockReturnValue([
			{ port: 3000, status: "ready", kind: "server", command: "npm start" },
			{ port: 9000, status: "exited", kind: "server", command: "old" },
		]);
		await expect(preview("http://10.58.8.251:5173/")).rejects.toThrow(
			"Servers that answer now: http://127.0.0.1:3000 (npm start), http://127.0.0.1:5174.",
		);
		list.mockReturnValue([]);
		isPortBusy.mockImplementation(async () => false);
		await expect(preview("http://localhost:5173/")).rejects.toThrow(
			"No server answers on the usual ports",
		);
		await expect(preview("https://example.com/")).rejects.toThrow(
			/\(refused\)\.$/,
		);
		checkPage.mockReset();
	});

	it("uses the native HTTP client and pages long text", async () => {
		const sendRequest = vi.fn((url, options, ok) =>
			ok({
				status: 200,
				headers: { "content-type": "text/plain" },
				data: "x".repeat(15000),
			}),
		);
		vi.stubGlobal("Bridge", { http: { sendRequest } });
		const first = await tool("read_url").run(
			{ url: "https://a.dev/f.txt" },
			{},
		);
		expect(sendRequest).toHaveBeenCalled();
		expect(first).toMatch(/read_url with offset 12000/);
		const rest = await tool("read_url").run(
			{ url: "https://a.dev/f.txt", offset: 12000 },
			{},
		);
		expect(rest).not.toMatch(/more characters/);
	});

	it("refuses non-web URLs", async () => {
		await expect(
			tool("read_url").run({ url: "file:///data/keys" }, {}),
		).rejects.toThrow(/Only http/);
	});

	it("gives the page a view that cannot reach Kite's storage, and says what it saw", async () => {
		checkPage.mockResolvedValue({
			title: "Todo",
			text: "Milk",
			errors: ["Uncaught Error: x (/app.js:3)"],
			failed: [],
			dialogs: [],
			steps: ['click "Add": Clicked'],
			controls: ['button "Add"'],
		});
		const steps = [{ action: "click", target: "Add" }];
		const report = await tool("preview_page").run(
			{ url: "http://127.0.0.1:5173/", steps },
			{},
		);
		expect(checkPage).toHaveBeenCalledWith(
			"http://127.0.0.1:5173/",
			steps,
			undefined,
		);
		expect(report).toMatch(/HTTP 200/);
		expect(report).toMatch(/Steps \(1\):\nclick "Add": Clicked/);
		expect(report).toMatch(/Errors \(1\):\nUncaught Error: x \(\/app.js:3\)/);
		expect(report).toMatch(/Buttons and fields \(1\):\nbutton "Add"/);
		expect(report).toMatch(/Visible text:\nMilk/);
	});
});
