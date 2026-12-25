// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

const { disk, opened, said } = vi.hoisted(() => ({
	disk: new Map(),
	opened: [],
	said: [],
}));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		exists: async () => disk.has(url),
		async readFile() {
			if (!disk.has(url)) throw new Error("Path not found");
			return disk.get(url);
		},
	}),
}));
vi.mock("cm/editorUtils", () => ({ getDocText: (doc) => doc }));
vi.mock("components/tutorial", () => ({ default: () => {} }));
vi.mock("dialogs/alert", () => ({ default: () => {} }));
vi.mock("lib/codeRunner", () => ({ runsInTerminal: () => false }));
vi.mock("lib/editorFile", () => ({ default: class {} }));
vi.mock("lib/openFolder", () => ({ default: { find: () => null } }));
vi.mock("lib/settings", () => ({
	default: {
		value: { serverPort: 8158, previewPort: 8158, host: "localhost" },
	},
}));
vi.mock("native/browser", () => ({
	default: { open: (src) => opened.push(src) },
}));
vi.mock("pages/markdownPreview", () => ({ default: () => {} }));
vi.mock("pages/markdownPreview/renderer", () => ({
	isMarkdownPath: () => false,
	renderPlainMarkdown: (text) => `<h1>${text.slice(2)}</h1>`,
}));
vi.mock("preview/problems", () => ({ default: { pageLoaded() {} } }));
vi.mock("preview/servedFile", () => ({ default: async (path) => path }));
vi.mock("utils/helpers", () => ({
	default: { uuid: () => "u1", error: (error) => said.push(error) },
}));

const { default: run } = await import("lib/run");
let answers;
let handler;
let tries;
let portIsFree;

beforeEach(() => {
	disk.clear();
	opened.length = 0;
	said.length = 0;
	answers = new Map();
	tries = 0;
	portIsFree = () => true;
	localStorage.__init_runPreview = "true";
	globalThis.DATA_STORAGE = "file:///data";
	globalThis.ASSETS_DIRECTORY = "file:///assets";
	globalThis.editorManager = { getFile: () => null };
	globalThis.CreateServer = (port, onStart, onError) => {
		tries++;
		if (tries < 100) {
			queueMicrotask(() => (portIsFree(port) ? onStart() : onError("in use")));
		}
		return {
			stop() {},
			setOnRequestHandler(callback) {
				handler = callback;
			},
			send: (id, answer) => answers.set(id, answer),
		};
	};
});

it.each([
	["a#b.html", "a%23b.html"],
	["50% off?.html", "50%25%20off%3F.html"],
	["صفحہ.html", encodeURIComponent("صفحہ.html")],
])("opens a page that is called %s", async (name, address) => {
	await start(name, "<h1>Hi</h1>");
	expect(opened).toEqual([`http://127.0.0.1:8158/${address}`]);
	expect((await ask(`/${name}`)).body).toContain("<h1>Hi</h1>");
});

it("leaves the scripts of a page as they are written", async () => {
	const script = '<script src="https://cdn.example/x.js"></script>';
	await start("index.html", `<head>${script}</head>`);
	expect((await ask("/index.html")).body).toContain(script);
});

it("names the letters of a page, so its scripts are read right too", async () => {
	await start("index.html", '<script src="app.js"></script>');
	const { headers } = await ask("/index.html");
	expect(headers["Content-Type"]).toBe("text/html; charset=utf-8");
});

it("gives a script the text of a Markdown file, and a reader a page", async () => {
	await start("index.html", "");
	disk.set("file:///p/README.md", "# Read me");
	const asked = await ask("/README.md", { accept: "*/*" });
	expect(asked).toMatchObject({ status: 200, body: "# Read me" });
	expect(asked.headers["Content-Type"]).toBe("text/markdown; charset=utf-8");
	const page = await ask("/README.md", { accept: "text/html,*/*" });
	expect(page.body).toContain("<body><h1>Read me</h1></body>");
	expect((await ask("/missing.md")).status).toBe(404);
});

it("does not follow a link to the user's keys", async () => {
	const secrets = ["notes.txt", "README.md", "about.html", "LICENSE"];
	vi.stubGlobal("system", {
		realPlace(folder, url, resolve) {
			const name = url.slice(folder.length).replace(/^\//, "");
			resolve(secrets.includes(name) ? "../.ssh/id_rsa" : name);
		},
	});
	await start("index.html", "<h1>Hi</h1>");
	disk.set("file:///p/app.js", "1");
	for (const name of secrets) disk.set(`file:///p/${name}`, "my key");
	for (const name of [...secrets, "about"]) {
		expect((await ask(`/${name}`)).status, name).toBe(404);
	}
	expect((await ask("/app.js")).status).toBe(200);
	expect((await ask("/index.html")).body).toContain("Hi");
	vi.unstubAllGlobals();
});

it("takes the next port when one is taken, and gives up in the end", async () => {
	portIsFree = (port) => port === 8160;
	await start("index.html", "");
	expect(opened).toEqual(["http://127.0.0.1:8160/index.html"]);
	portIsFree = () => false;
	tries = 0;
	await start("index.html", "");
	expect(tries).toBe(20);
	expect(said).toEqual(["in use"]);
});

async function start(filename, text) {
	const uri = `file:///p/${filename}`;
	disk.set(uri, text);
	const file = { filename, uri, location: "file:///p", canRun: () => true };
	await run(false, "inapp", true, file);
	await new Promise((resolve) => setTimeout(resolve, 5));
}

async function ask(path, headers = {}) {
	const requestId = `${path} ${headers.accept}`;
	handler({ requestId, path, headers });
	await vi.waitFor(() => expect(answers.has(requestId)).toBe(true), 500);
	return answers.get(requestId);
}
