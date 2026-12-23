// Every extension of the store on one phone, and the ones that need Android's
// terminal or the internet. Last, because so many extensions change the app.
const http = require("node:http");
const { closeAll, dismiss, started } = require("../app.cjs");
const { openStore, install } = require("./extensions.cjs");
const { extensions } = require("../../../extensions/registry.json");
const HOST = new URL(process.env.PROVIDER_HOST || "http://10.0.2.2:8791");
const START = "am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity";
const BODY = '{"name":"چائے $HOME"}';
const PACKAGES = `{
  "dependencies": {
    "is-odd": "3.0.0",
    "lodash": "^4.17.20",
    "left-pad": "1.3.0"
  }
}
`;

module.exports = [
	{
		id: "EXT-1",
		title: "Every extension of the store installs, and starts after a restart",
		seconds: 400,
		async run(kite) {
			const { js, sh, APP } = kite;
			await closeAll(js);
			await openStore(js);
			const slow = [];
			for (const { name } of extensions) {
				// Earlier checks installed some of them.
				if (await isInstalled(js, name)) continue;
				const { seconds } = await install(js, name);
				if (seconds > 5) slow.push([name, seconds]);
			}
			const shot = kite.shot("all-extensions");
			await closeAll(js);
			const before = await running(js);
			sh(`am force-stop ${APP}`);
			const began = Date.now();
			sh(START);
			await kite.connect();
			await started(js);
			const startSeconds = (Date.now() - began) / 1000;
			await kite.sleep(4000);
			await dismiss(js);
			const after = await running(js);
			if (before.length < 20 || String(after) !== String(before)) {
				throw new Error(JSON.stringify({ before, after }));
			}
			const shots = [shot, kite.shot("all-extensions-restarted")];
			return { installed: extensions.length, slow, startSeconds, after, shots };
		},
	},
	{
		id: "EXT-2",
		title: "HTTP Client sends a request from the phone and shows the answer",
		seconds: 90,
		async run(kite) {
			const { js } = kite;
			const seen = [];
			const server = await listen(seen);
			try {
				const { port } = server.address();
				const said = await js(
					`acode.execCommand("kite-http-client");
					const page = await until(() => $(".kite-http"), 8000);
					const set = (name, value) => { page.querySelector("." + name).value = value; };
					set("method", "POST");
					set("url", data.url);
					set("headers", "Content-Type: application/json\\nX-Kite: it's \\"here\\"");
					set("body", data.body);
					page.querySelector(".send").click();
					const meta = page.querySelector("div.meta");
					await until(() => /ms/.test(meta.innerText), 30000);
					return [meta.innerText, page.querySelector(".out").innerText];`,
					{ url: `http://${HOST.hostname}:${port}/items?a=[1]`, body: BODY },
				);
				const shot = kite.shot("http-client");
				await closeAll(js);
				const [{ request, header, body }] = seen;
				if (
					!said[0].startsWith("201 Created") ||
					JSON.parse(said[1]).id !== 7 ||
					request !== "POST /items?a=[1]" ||
					header !== `it's "here"` ||
					body !== BODY
				)
					throw new Error(JSON.stringify({ said, seen }));
				return { said, seen, shot };
			} finally {
				server.close();
			}
		},
	},
	{
		id: "EXT-3",
		title: "Package Updates finds newer versions on npm and writes them",
		seconds: 90,
		async run(kite) {
			const { js } = kite;
			await js(
				`acode.newEditorFile("package.json", { text: data });
				await sleep(1200);
				acode.execCommand("kite-package-updates");
				await until(() => /can be/.test($(".kite-updates .status")?.textContent), 40000);
				return 1;`,
				PACKAGES,
			);
			const found = await js(
				"$$('.kite-updates .item').map((it) => it.innerText.replace(/\\n+/g, ' | '))",
			);
			const shot = kite.shot("package-updates");
			await kite.tap(".kite-updates .all");
			await closeAll(js);
			const text = await js("editorManager.editor.state.doc.toString()");
			await js("await editorManager.activeFile.remove(true); return 1");
			const { dependencies } = JSON.parse(text);
			if (
				dependencies.lodash === "^4.17.20" ||
				!/^\^4\./.test(dependencies.lodash) ||
				dependencies["is-odd"] !== "3.0.1" ||
				dependencies["left-pad"] !== "1.3.0"
			)
				throw new Error(JSON.stringify({ found, dependencies }));
			return { found, dependencies, shot };
		},
	},
];

function isInstalled(js, name) {
	return js(
		`const search = $(".ext-header input");
		search.value = data;
		search.dispatchEvent(new Event("input", { bubbles: true }));
		const item = await until(() => $$(".ext-item").find((it) => it.innerText.startsWith(data) && it.querySelector(".ext-more, .ext-action")), 15000);
		return Boolean(item.querySelector(".ext-more"));`,
		name,
	);
}

/** Commands of the store's extensions that can be used now. */
function running(js) {
	return js(
		`acode.listCommands().map((it) => it.name).filter((it) => it.startsWith("kite-")).sort()`,
	);
}

function listen(seen) {
	const server = http.createServer((request, response) => {
		let body = "";
		request.on("data", (data) => {
			body += data;
		});
		request.on("end", () => {
			const { method, url, headers } = request;
			seen.push({
				request: `${method} ${url}`,
				header: headers["x-kite"],
				body,
			});
			response.writeHead(201, { "Content-Type": "application/json" });
			response.end('{"id":7}\n');
		});
	});
	return new Promise((resolve) => {
		server.listen(0, "0.0.0.0", () => resolve(server));
	});
}
