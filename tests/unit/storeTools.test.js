// @vitest-environment happy-dom
// Kite's own store extensions, taken from the zips the app installs.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import { Worker as Thread } from "node:worker_threads";
import { EditorState } from "@codemirror/state";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bundleTools } from "../../dev/scripts/packExtensions";
import tools from "../../extensions/kite/tools/tools.json";
import registry from "../../extensions/registry.json";

const DIST = join(import.meta.dirname, "../../extensions/dist");
const commands = new Map();
const parts = new Map();
const blobs = new Map();
let view;
let stop;

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	document.head.innerHTML = "";
	document.body.innerHTML = "";
	commands.clear();
	parts.clear();
	globalThis.app = document.body;
	window.toast = vi.fn();
	const file = { type: "editor", uri: "file:///p/a.md", filename: "a.md" };
	vi.stubGlobal("editorManager", {
		activeFile: file,
		files: [],
		on: vi.fn(),
		off: vi.fn(),
	});
	parts.set("actionStack", { push: vi.fn(), remove: vi.fn() });
	parts.set("page", makePage);
	window.acode = {
		setPluginInit: (id, init) => parts.set(`init ${id}`, init),
		setPluginUnmount: (id, unmount) => parts.set(`unmount ${id}`, unmount),
		addCommand: (command) => commands.set(command.name, command),
		removeCommand: (name) => commands.delete(name),
		require: (name) => parts.get(name),
		select: vi.fn(),
		prompt: vi.fn(),
		alert: vi.fn(),
	};
});

afterEach(() => {
	stop?.();
	stop = null;
	vi.unstubAllGlobals();
});

describe("every extension of the store", () => {
	it.each(
		registry.extensions.map((entry) => [entry.id, entry]),
	)("%s starts from its zip and leaves nothing behind", async (id, entry) => {
		parts.set("sidebarApps", { add: vi.fn(), remove: vi.fn() });
		parts.set("editorThemes", {
			register: vi.fn(() => true),
			unregister: vi.fn(),
		});
		const { manifest } = await start(id);
		expect(manifest).toMatchObject({ id, version: entry.version });
		expect(entry.download).toMatch(new RegExp(`/extensions/dist/${id}.zip$`));
		const added = parts.get("sidebarApps").add.mock.calls.length;
		const themes = parts.get("editorThemes").register.mock.calls.length;
		expect(commands.size + added + themes).toBeGreaterThan(0);

		parts.get(`unmount ${id}`)();
		expect(commands.size).toBe(0);
		expect(parts.get("sidebarApps").remove).toHaveBeenCalledTimes(added);
		expect(parts.get("editorThemes").unregister).toHaveBeenCalledTimes(themes);
		expect(document.head.children).toHaveLength(0);
		expect(document.body.children).toHaveLength(0);
	});
});

it("the zips hold the tools as they are written now", async () => {
	const bundles = await bundleTools(tools);
	for (const { id } of tools) {
		const zip = await openZip(id);
		const packed = await zip.file("main.js").async("text");
		expect(packed === bundles[id], `${id}: run packExtensions.js`).toBe(true);
	}
});

describe("regex tester", () => {
	beforeEach(() => {
		vi.stubGlobal("Worker", ThreadWorker);
		vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
			blobs.set("blob:1", blob);
			return "blob:1";
		});
		vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
	});

	afterEach(() => vi.restoreAllMocks());

	it("says so when a pattern would run for years, and works on after it", async () => {
		await start("kite.tools.regex");
		commands.get("kite-regex-tester").exec();
		type(".text", `${"a".repeat(40)}!`);
		type(".pattern", "(a+)+$");
		await vi.waitFor(
			() => expect(status()).toBe("This pattern takes too long on this text"),
			4000,
		);
		type(".text", "Write to hello@kite.dev");
		type(".pattern", "(\\w+)@(\\w+)");
		await vi.waitFor(() => expect(status()).toBe("1 match"), 4000);
		expect(document.querySelector(".kite-regex li").textContent).toBe(
			'"hello@kite" → $1="hello"  $2="kite"',
		);
	});

	const status = () =>
		document.querySelector(".kite-regex .status").textContent;

	function type(field, text) {
		const $field = document.querySelector(`.kite-regex ${field}`);
		$field.value = text;
		$field.dispatchEvent(new Event("input", { bubbles: true }));
	}
});

it("the pet stands above the quick tools, not on a button", async () => {
	const $footer = document.createElement("footer");
	$footer.id = "quick-tools";
	Object.defineProperty($footer, "offsetHeight", { value: 80 });
	document.body.append($footer);
	await start("kite.tools.pet");
	expect(document.querySelector(".kite-pet").style.bottom).toBe("84px");
	await parts.get("unmount kite.tools.pet")();
	expect(document.querySelector(".kite-pet")).toBeNull();
});

describe("text tools", () => {
	it("JSON keeps big numbers, 1.0 and repeated names", async () => {
		await start("kite.tools.json");
		const source = '{"id":12345678901234567890,"b":1.0,"b":2}';
		expect(await run("kite-json-pretty", source)).toBe(
			'{\n  "id": 12345678901234567890,\n  "b": 1.0,\n  "b": 2\n}',
		);
		expect(await run("kite-json-minify", source)).toBe(source);
		await run("kite-json-validate", '{\n"a": 1,\n}');
		expect(window.toast.mock.lastCall[0]).toMatch(/^Invalid JSON: .*line 3/);
	});

	it("encoders take big texts and keep the tags of a page", async () => {
		await start("kite.tools.encoders");
		const big = "سلام ".repeat(60000);
		const encoded = await run("kite-base64-encode", `«${big}»`);
		expect(Buffer.from(encoded, "base64").toString()).toBe(big);
		expect(await run("kite-html-decode", "«a <b>x</b> &lt;i&gt; &amp;»")).toBe(
			"a <b>x</b> <i> &",
		);
	});

	it("case changes understand other scripts and accents", async () => {
		await start("kite.tools.case");
		acode.select.mockResolvedValue("snake");
		expect(await run("kite-change-case", "«résumé Größe»")).toBe(
			"résumé_größe",
		);
		acode.select.mockResolvedValue("title");
		expect(await run("kite-change-case", "«élan vital»")).toBe("Élan Vital");
	});

	it("line tools leave the last line break where it is", async () => {
		await start("kite.tools.lines");
		acode.select.mockResolvedValue("sort");
		expect(await run("kite-line-tools", "b\na\n")).toBe("a\nb\n");
	});

	it("never changes a file that is read-only", async () => {
		for (const [id, command, text, choice] of [
			["kite.tools.json", "kite-json-pretty", '{"a":1}'],
			["kite.tools.encoders", "kite-base64-encode", "«abc»"],
			["kite.tools.case", "kite-change-case", "«abc»", "upper"],
			["kite.tools.lines", "kite-line-tools", "b\na", "sort"],
			["kite.tools.generators", "kite-insert-generated", "x", "uuid"],
			["kite.tools.cssunits", "kite-px-to-rem", "16px"],
			["kite.tools.numberbase", "kite-number-base", "«255»", "0xff"],
			["kite.tools.mdtable", "kite-format-md-table", "|a|\n|-|"],
		]) {
			await start(id);
			acode.select.mockResolvedValue(choice);
			const readOnly = [EditorState.readOnly.of(true)];
			expect(await run(command, text, readOnly), command).toBe(
				text.replace(/[«»]/g, ""),
			);
		}
	});

	it("file stats count 200,000 lines, and words with vowel signs once", async () => {
		await start("kite.tools.stats");
		await run("kite-file-stats", "x\n".repeat(200000));
		expect(statistic("Lines")).toBe(200000);
		await run("kite-file-stats", "हिन्दी में लिखो");
		expect(statistic("Words")).toBe(3);
	});

	it("tables keep escaped pipes and rows made of dashes", async () => {
		await start("kite.tools.mdtable");
		const table = "| a | b |\n|---|:-:|\n| `x \\| y` | long text |\n| - | - |";
		expect(await run("kite-format-md-table", table)).toBe(
			[
				"| a        | b         |",
				"| -------- | :-------: |",
				"| `x \\| y` | long text |",
				"| -        | -         |",
			].join("\n"),
		);
	});

	it("converts sizes but not the names of classes", async () => {
		await start("kite.tools.cssunits");
		expect(
			await run("kite-px-to-rem", ".mt-10px,#w8px{margin:-8px 16px .8px}"),
		).toBe(".mt-10px,#w8px{margin:-0.5rem 1rem 0.05rem}");
	});

	it("explains cron lines and refuses what is not one", async () => {
		await start("kite.tools.cron");
		const explain = async (line) => {
			acode.alert.mockClear();
			await run("kite-cron-explain", line);
			return acode.alert.mock.lastCall?.[1].replaceAll("<br>", "; ");
		};
		expect(await explain("30 9 * * MON-FRI /bin/backup")).toBe(
			"At 09:30; on Monday to Friday",
		);
		expect(await explain("0 0 1,15 * 7")).toBe(
			"At 00:00; on day 1, 15 of the month or on Sunday",
		);
		expect(await explain("*/1 0-6/2 * jan *")).toBe(
			"Every minute; during hours 0 to 6, every 2; in January; every day",
		);
		expect(await explain("this is not a cron")).toBeUndefined();
		expect(await explain("61 9 * * *")).toBeUndefined();
	});
});

describe("tools that show something from outside", () => {
	it("a style sheet cannot run a script in its animation preview", async () => {
		await start("kite.tools.cssanim");
		await run(
			"kite-preview-css-animation",
			"@keyframes a{to{}</style><script>parent.hacked=1</script>}",
		);
		const frame = document.querySelector("iframe");
		expect(frame.getAttribute("sandbox")).toBe("");
		expect(frame.srcdoc).not.toMatch(/<\/style><script/);
	});

	it("code snapshots work on WebViews without roundRect", async () => {
		await start("kite.tools.codesnap");
		const pen = new Proxy(
			{ roundRect: undefined },
			{
				get: (own, name) =>
					name in own
						? own[name]
						: () => ({ width: 100, addColorStop: () => {} }),
				set: () => true,
			},
		);
		vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen);
		HTMLCanvasElement.prototype.toBlob = (done) => done(new Blob(["png"]));
		HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,";
		parts.set("fs", (dir) => ({ createFile: async (name) => dir + name }));
		vi.stubGlobal("cordova", {
			file: { externalRootDirectory: "file:///sdcard/" },
		});
		acode.select.mockResolvedValue("Kite");
		await run("kite-code-snapshot", "const a = 1;");
		expect(acode.alert.mock.lastCall[1]).toContain(
			"/sdcard/Download/kite-snap-",
		);
	});

	it("the TODO list names the folder and survives a failed scan", async () => {
		const files = { "file:///p/src/": ["a.js", "// TODO: first"] };
		parts.set("addedfolder", [{ url: "file:///p/", title: "p" }]);
		parts.set("fs", (url) => ({
			lsDir: async () =>
				url === "file:///p/"
					? [{ name: "src", url: "file:///p/src/", isDirectory: true }]
					: [{ name: files[url][0], url: `${url}a.js`, isFile: true }],
			readFile: async () => "// TODO: first",
		}));
		let show;
		let select;
		parts.set("sidebarApps", {
			add: (_icon, _id, _title, init, _prepend, onSelected) => {
				show = init;
				select = onSelected;
			},
			remove: vi.fn(),
		});
		await start("kite.tools.todos");
		const list = document.createElement("div");
		vi.stubGlobal("editorManager", {
			get files() {
				throw new Error("not ready");
			},
		});
		await Promise.resolve(show(list)).catch(() => {});
		vi.stubGlobal("editorManager", { files: [] });
		await select();
		await vi.waitFor(() => expect(list.textContent).toContain("first"));
		expect(list.querySelector(".file").textContent).toContain("src/a.js");
	});
});

describe("Package Updates", () => {
	const newest = {
		"https://registry.npmjs.org/express/latest": { version: "5.1.0" },
		"https://registry.npmjs.org/@scope%2Ftool/latest": { version: "1.4.2" },
		"https://registry.npmjs.org/left-pad/latest": {
			version: "1.3.0",
			deprecated: "use String.prototype.padStart()",
		},
		"https://registry.npmjs.org/zero/latest": { version: "0.3.0" },
		"https://registry.npmjs.org/new/latest": { version: "2.0.0" },
		"https://pypi.org/pypi/Django/json": { info: { version: "5.2.1" } },
		"https://pypi.org/pypi/requests/json": { info: { version: "2.32.3" } },
	};

	beforeEach(async () => {
		vi.stubGlobal("fetch", async (url) => ({
			ok: url in newest,
			status: url in newest ? 200 : 404,
			json: async () => newest[url],
		}));
		await start("kite.tools.updates");
	});

	it("writes safe updates first and leaves everything else as it was", async () => {
		const source = `{
  "name": "shop", "version": "1.0.0",
  "scripts": { "zero": "0.1.0" },
  "dependencies": {
    "express": "^4.18.2",
    "@scope/tool":"~1.4.0",
    "left-pad": "1.3.0",
    "mine": "file:../mine",
    "zero": "0.2.9",
    "new": "3.0.0-beta.1"
  },
  "devDependencies": { "@scope/tool": "1.0.0", "private": "^1.0.0" }
}`;
		await open("package.json", source);
		expect(rows()).toEqual([
			"express4.18.2 → 5.1.0 · may need changes in your codeUpdate",
			"@scope/tool1.4.0 → 1.4.2Update",
			"left-padDeprecated: use String.prototype.padStart()",
			"zero0.2.9 → 0.3.0 · may need changes in your codeUpdate",
			"@scope/tool1.0.0 → 1.4.2Update",
			"privateNot in the public registry",
		]);
		document.querySelector(".kite-updates .all").click();
		const safe = source
			.replace("~1.4.0", "~1.4.2")
			.replace('"@scope/tool": "1.0.0"', '"@scope/tool": "1.4.2"');
		expect(text()).toBe(safe);
		document.querySelector(".kite-updates .item button").click();
		expect(text()).toBe(safe.replace("^4.18.2", "^5.1.0"));
		expect(window.toast.mock.lastCall[0]).toContain("npm install");
	});

	it("reads requirements.txt with extras, comments and ranges", async () => {
		const source =
			"# web\nDjango[argon2] == 4.2 ; python_version > '3.8'\nrequests>=2.31.0,<3\n-r more.txt\nflask\n";
		await open("requirements.txt", source);
		expect(rows()).toHaveLength(2);
		document.querySelector(".kite-updates .item button").click();
		expect(text()).toBe(source.replace("== 4.2 ", "== 5.2.1 "));
	});

	async function open(filename, doc) {
		await run("kite-file", doc);
		const file = {
			type: "editor",
			filename,
			makeActive: vi.fn(),
			get session() {
				return { doc: view.state.doc };
			},
		};
		editorManager.activeFile = file;
		await commands.get("kite-package-updates").exec();
		await vi.waitFor(() =>
			expect(document.querySelector(".status").textContent).toMatch(/can be/),
		);
	}

	function rows() {
		return [...document.querySelectorAll(".kite-updates .item")].map(
			(row) => row.textContent,
		);
	}
});

describe("HTTP client", () => {
	let server;
	let answer;
	let asked;

	beforeEach(async () => {
		asked = "";
		server = net.createServer((socket) => {
			socket.on("data", (data) => {
				asked += data;
				socket.end(answer);
			});
		});
		await new Promise((done) => server.listen(0, "127.0.0.1", done));
		stop = () => server.close();
		window.Terminal = { isInstalled: async () => true };
		vi.stubGlobal("Terminal", window.Terminal);
		window.Executor = { BackgroundExecutor: { start: likeAndroid } };
		vi.stubGlobal("Executor", window.Executor);
		await start("kite.tools.http");
		await commands.get("kite-http-client").exec();
	});

	it("shows status, headers and text of the answer", async () => {
		answer =
			'HTTP/1.1 201 Made\r\nX-One: 1\r\nContent-Type: application/json\r\n\r\n{"id":12345678901234567890}';
		await send("POST", "/a?list[]=1&b={x}", '{"name":"O\'Neil"}');
		expect(shown(".meta")).toContain("201");
		expect(shown(".hdr")).toContain("X-One: 1");
		expect(shown(".out")).toBe('{\n  "id": 12345678901234567890\n}');
		expect(asked).toMatch(/^POST \/a\?list\[\]=1&b=\{x\} HTTP/);
		expect(asked).toContain('{"name":"O\'Neil"}');
	});

	it("shows what a server says as text, never as a part of Kite", async () => {
		answer =
			"HTTP/1.1 200 <img src=x onerror=alert(1)>\r\nA: 1\r\n\r\n<b>hi</b>";
		await send("GET", "/");
		expect(document.querySelectorAll(".kite-http img, .out b")).toHaveLength(0);
		expect(shown(".meta")).toContain("<img src=x");
	});

	it("does not wait for the text of a HEAD request", async () => {
		answer = "HTTP/1.1 200 OK\r\nContent-Length: 5000\r\n\r\n";
		const began = Date.now();
		await send("HEAD", "/");
		expect(Date.now() - began).toBeLessThan(5000);
		expect(shown(".meta")).toContain("200");
		expect(asked).toMatch(/^HEAD /);
	});

	async function send(method, path, body = "") {
		const field = (name) => document.querySelector(`.kite-http .${name}`);
		field("method").value = method;
		field("url").value = `http://127.0.0.1:${server.address().port}${path}`;
		field("body").value = body;
		field("send").click();
		await vi.waitFor(
			() => expect(shown(".meta")).toMatch(/\d ms|error|curl/i),
			{ timeout: 8000 },
		);
	}

	function shown(selector) {
		return document.querySelector(`.kite-http ${selector}`).textContent;
	}
});

function openZip(id) {
	return JSZip.loadAsync(readFileSync(join(DIST, `${id}.zip`)));
}

/** Loads an extension the way the app does, from its zip. */
async function start(id) {
	const zip = await openZip(id);
	const manifest = JSON.parse(await zip.file("plugin.json").async("text"));
	new Function(await zip.file("main.js").async("text"))();
	await parts.get(`init ${id}`)();
	return { manifest };
}

/** Runs a command on a text; « and » mark the selection in it. */
async function run(name, marked, extensions = []) {
	const anchor = Math.max(0, marked.indexOf("«"));
	const end = marked.indexOf("»");
	view = {
		state: EditorState.create({
			doc: marked.replace(/[«»]/g, ""),
			selection: { anchor, head: end < 0 ? anchor : end - 1 },
			extensions,
		}),
		dispatch(spec) {
			this.state = this.state.update(spec).state;
		},
		focus() {},
	};
	editorManager.editor = view;
	await commands.get(name)?.exec(view);
	return text();
}

function text() {
	return view.state.doc.toString();
}

/** A browser's worker, on a thread of Node. */
class ThreadWorker {
	constructor(url) {
		const code = `const { parentPort } = require("node:worker_threads");
			globalThis.postMessage = (data) => parentPort.postMessage(data);
			parentPort.on("message", (data) => onmessage({ data }));`;
		this.thread = blobs
			.get(url)
			.text()
			.then((source) => {
				const thread = new Thread(`${code}\n${source}`, { eval: true });
				thread.on("message", (data) => this.onmessage({ data }));
				return thread;
			});
	}

	postMessage(data) {
		this.thread.then((thread) => thread.postMessage(data));
	}

	terminate() {
		this.thread.then((thread) => thread.terminate());
	}
}

function statistic(label) {
	const page = document.createElement("div");
	page.innerHTML = acode.alert.mock.lastCall[1];
	const row = [...page.querySelectorAll("tr")].find((it) =>
		it.textContent.startsWith(label),
	);
	return Number(row.querySelector("b").textContent.replace(/\D/g, ""));
}

function makePage() {
	const page = document.createElement("div");
	Object.defineProperty(page, "body", {
		set: (body) => page.append(body),
	});
	page.hide = () => {
		page.onhide?.();
		page.replaceWith();
	};
	return page;
}

/** Android passes on one line at a time, without its line break. */
async function likeAndroid(command, tell) {
	const child = spawn("sh", ["-c", command]);
	for (const type of ["stdout", "stderr"]) {
		let all = "";
		child[type].on("data", (data) => {
			all += data;
		});
		child[type].on("end", () => {
			for (const line of all.replace(/\n$/, "").split(/\r?\n/)) {
				if (all) tell(type, line);
			}
		});
	}
	child.on("close", (code) => tell("exit", String(code)));
	return String(child.pid);
}
