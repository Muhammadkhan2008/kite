// Run panel, previews and their errors (Review 6: P1-01, P1-02, C01, B01-B04).
const http = require("node:http");
const {
	answer,
	ask,
	atRest,
	closeAll,
	openFolder,
	says,
	useProvider,
} = require("../app.cjs");
const { type, content } = require("../shell.cjs");
const CARDS = `$$(".rp-card").map((it) => it.innerText.replace(/\\n+/g, " | "))`;

module.exports = [
	{
		id: "C01",
		title:
			"Stop frees the port; when it is taken, card and server move together",
		seconds: 150,
		async run(kite) {
			const { js } = kite;
			await openFolder(kite, "shop");
			await openPanel(js);
			await press(js, "Serve static files");
			const first = await port(js);
			const page = await get(kite, first, "/index.html");
			const shot = kite.shot("server-running");
			await press(js, "Stop");
			await js(
				"return await until(() => $('.rp-card') && !/ready|starting/.test($('.rp-card').className), 15000)",
			);
			let gone = "still answers";
			try {
				await get(kite, first, "/index.html");
			} catch (error) {
				gone = error.message;
			}
			if (gone === "still answers") throw new Error("the old port answers");
			// Now something else has the port, so Kite offers another one.
			await type(kite, `nc -lk -p ${first} -e cat >/dev/null 2>&1 & BUSY=$!`);
			await kite.sleep(1500);
			await openPanel(js);
			await press(js, "Serve static files");
			const question = await js(
				"return await until(() => $$('.prompt:not(.hide)').at(-1)?.innerText, 10000)",
			);
			const questionShot = kite.shot("port-in-use");
			await js(
				"$$('.prompt:not(.hide) button').at(-1).click(); await sleep(1500); return 1",
			);
			const second = await port(js);
			const moved = await get(kite, second, "/index.html");
			const movedShot = kite.shot("server-on-new-port");
			await press(js, "Stop");
			await type(kite, "kill $BUSY");
			const answer = {
				first,
				type: page.type,
				utf8: page.body.includes("café ✓"),
				afterStop: gone,
				question,
				second,
				statusOnNewPort: moved.status,
				shots: [shot, questionShot, movedShot],
			};
			if (second === first || moved.status !== 200 || !answer.utf8)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "B01",
		title: "Two projects run side by side; stopping one keeps the other",
		seconds: 200,
		async run(kite) {
			const { js, dir } = kite;
			await type(
				kite,
				"command -v python3 >/dev/null || apk add python3 >/dev/null 2>&1; echo end > /sdcard/Kite-check/python.txt",
			);
			await content(kite, `${dir}/python.txt`, 120000);
			await openPanel(js);
			await custom(js, "python3 -m http.server 8173", "8173");
			const shop = await answers(kite, 8173);
			await closeAll(js);
			await openFolder(kite, "blog");
			await openPanel(js);
			const seenByBlog = await js(CARDS);
			await custom(js, "python3 -m http.server 8260", "8260");
			const blog = await answers(kite, 8260);
			const shot = kite.shot("two-projects");
			await press(js, "Stop");
			await kite.until(
				() =>
					get(kite, 8260, "/").then(
						() => false,
						() => true,
					),
				20000,
			);
			const after = await get(kite, 8173, "/index.html");
			const answer = {
				seenByBlog,
				shop: shop.body.includes("Shop"),
				blog: blog.body.includes("Blog"),
				shopAfterBlogStopped: after.status,
				shot,
			};
			if (
				!answer.shop ||
				!answer.blog ||
				after.status !== 200 ||
				// The user sees every server, each with its project's name.
				!seenByBlog.every((card) => card.includes(" | shop · "))
			)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "RUN-1",
		title: "Errors of a previewed page show on the Problems page",
		seconds: 120,
		async run(kite) {
			const { js, sh, uri } = kite;
			await closeAll(js);
			await openFolder(kite, "shop");
			sh(
				"printf 'const price = 5;\\nmissing.call();\\n' > /sdcard/Kite-check/shop/src/app.js",
			);
			await js(
				"await acode.require('openFile')(data + '/shop/index.html', { render: true }); await sleep(1500); acode.exec('run'); await sleep(9000); return 1",
				uri,
			);
			const preview = kite.shot("preview");
			sh("input keyevent 4");
			await kite.sleep(1500);
			const count = await js("$('header .problems-button')?.dataset.count");
			const header = kite.shot("problems-in-header");
			await kite.tap("header .problems-button");
			await js("await until(() => $('.preview-problems'), 8000); return 1");
			const rows = await js(
				"$$('.preview-problems .problem').map((it) => it.innerText.replace(/\\n+/g, ' | '))",
			);
			const shot = kite.shot("preview-problems");
			await closeAll(js);
			if (!rows.some((it) => /missing/.test(it) && /app\.js:2/.test(it)))
				throw new Error(JSON.stringify(rows));
			return { rows, count, shots: [preview, header, shot] };
		},
	},
	{
		id: "LINK-1",
		title:
			"A link in a project takes neither the agent nor a preview to the user's keys",
		seconds: 150,
		async run(kite) {
			const { js, dir, provider } = kite;
			await closeAll(js);
			await atRest(js);
			await js(
				"for (const it of [...addedFolder]) it.remove?.(); localStorage.removeItem('kite.project'); return 1",
			);
			// The phone's shared storage knows no links, Kite's Linux does.
			await type(
				kite,
				`mkdir -p ~/private ~/linked; echo KEY-OF-THE-USER > ~/private/key; echo hello > ~/linked/plain.txt; ln -sf ../private/key ~/linked/notes.txt; ln -sf plain.txt ~/linked/same.txt; kite ~/linked; (cat ~/linked/notes.txt; echo end) > ${dir}/linked.txt`,
			);
			const [behind] = await content(kite, `${dir}/linked.txt`);
			await js(
				"return await until(() => addedFolder.some((it) => it.title === 'linked'), 30000) && 1",
			);
			await useProvider(js);
			provider.play([
				{ tool: "read_file", args: { path: "notes.txt" } },
				{ tool: "read_file", args: { path: "same.txt" } },
				{ text: "Read what I could." },
			]);
			await ask(js, "Read the notes");
			await says(js, "Read what I could.");
			const [, notes, same] = provider.requests.map(
				({ body }) => body.messages.at(-1).content,
			);
			const shots = [kite.shot("link-out")];
			await closeAll(js);
			await openPanel(js);
			await press(js, "Serve static files");
			const at = await port(js);
			const preview = {};
			for (const name of ["notes.txt", "same.txt", "plain.txt"]) {
				const { status, body } = await get(kite, at, `/${name}`);
				preview[name] = `${status} ${body.trim()}`;
			}
			await press(js, "Stop");
			await openFolder(kite, "shop");
			const seen = { behind, notes, same, preview, shots };
			if (
				behind !== "KEY-OF-THE-USER" ||
				!notes.includes("leads out of the project") ||
				!same.includes("hello") ||
				preview["notes.txt"] !== "403 Outside of the project" ||
				preview["same.txt"] !== "200 hello" ||
				preview["plain.txt"] !== "200 hello"
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
];

async function openPanel(js) {
	await js(
		"if (!$('.run-panel')?.offsetParent) acode.exec('run-panel'); await until(() => $('.run-panel')?.offsetParent); await sleep(700); return 1",
	);
}

async function press(js, name) {
	await js(
		`const button = await until(() => $$(".run-panel button").find((it) => !it.disabled && it.innerText.trim().endsWith(data)), 15000);
		button.click();
		await sleep(1500);
		return 1;`,
		name,
	);
}

/** Starts a server with "Custom command". */
async function custom(js, command, at) {
	await press(js, "Custom command");
	for (const value of [command, at]) await answer(js, value);
}

/** The port on the newest card. */
async function port(js) {
	const url = await js(
		"return await until(() => $('.rp-card.ready .rp-meta code')?.innerText, 30000)",
	);
	return Number(new URL(url).port);
}

function answers(kite, at) {
	return kite.until(
		() => get(kite, at, "/index.html").catch(() => null),
		40000,
	);
}

/** Reads a page of a server on the phone, from this computer. */
function get({ adb }, at, path) {
	const local = 20000 + at;
	adb(["forward", `tcp:${local}`, `tcp:${at}`]);
	return new Promise((resolve, reject) => {
		const request = http.get(
			{ host: "127.0.0.1", port: local, path, agent: false, timeout: 8000 },
			async (response) => {
				let body = "";
				response.setEncoding("utf8");
				for await (const part of response) body += part;
				resolve({
					status: response.statusCode,
					type: response.headers["content-type"],
					body,
				});
			},
		);
		request.on("timeout", () => request.destroy(new Error("no answer")));
		request.on("error", reject);
	});
}
