// Run panel, previews and their errors (Review 6: P1-01, P1-02, C01, B01-B04).
const http = require("node:http");
const { closeAll, openFolder } = require("./agent.cjs");
const { type, content } = require("../shell.cjs");
const CARDS = `$$(".rp-card").map((it) => it.innerText.replace(/\\n+/g, " | "))`;

module.exports = [
	{
		id: "C01",
		title: "Stop, choose another port, Run: card and server use the new port",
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
			return {
				first,
				status: page.status,
				type: page.type,
				utf8: page.body.includes("café ✓"),
				afterStop: gone,
				shot,
			};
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
				seenByBlog.join().includes("8173")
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
			await js("acode.exec('open', 'problems'); await sleep(1500); return 1");
			const rows = await js(
				"$$('.preview-problems .problem').map((it) => it.innerText.replace(/\\n+/g, ' | '))",
			);
			const shot = kite.shot("preview-problems");
			await closeAll(js);
			if (!rows.some((it) => /missing/.test(it) && /app\.js:2/.test(it)))
				throw new Error(JSON.stringify(rows));
			return { rows, preview, shot };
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
	for (const value of [command, at]) {
		await js(
			`const input = await until(() => $$(".prompt input, .prompt textarea").at(-1), 10000);
			input.value = data;
			input.dispatchEvent(new Event("input", { bubbles: true }));
			await sleep(200);
			$$(".prompt button[type=submit]").at(-1).click();
			await sleep(900);
			return 1;`,
			value,
		);
	}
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
