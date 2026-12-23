// What the page keeps when Android changes its window, or makes a new one.
const { closeAll, started } = require("../app.cjs");

const PORT = 18997;
const SERVE =
	"return await new Promise((ok, no) => Bridge.exec(ok, no, 'Server', 'start', [data]))";

module.exports = [
	{
		id: "LIFE-5",
		title: "Another text size and display size do not restart the page",
		async run(kite) {
			const { js, sh } = kite;
			await js("window.samePage = true; return 1");
			const before = await js("devicePixelRatio");
			const density = Number(sh("wm density").match(/(\d+)\s*$/)[1]);
			let during;
			try {
				sh("settings put system font_scale 1.3");
				sh(`wm density ${density - 60}`);
				await kite.sleep(4000);
				during = await js(
					"({ samePage: window.samePage === true, scale: devicePixelRatio, header: $('#root header').offsetHeight > 0 })",
				);
				during.shot = kite.shot("larger-text");
			} finally {
				sh("settings put system font_scale 1.0");
				sh("wm density reset");
			}
			await kite.sleep(3000);
			const after = await js(
				"({ samePage: window.samePage === true, scale: devicePixelRatio })",
			);
			if (!during.samePage || !during.header || !after.samePage)
				throw new Error(JSON.stringify({ during, after }));
			if (during.scale >= before || after.scale !== before)
				throw new Error(JSON.stringify({ before, during, after }));
			return { before, during, after };
		},
	},
	{
		id: "LIFE-6",
		title:
			"A new window for a new theme of the phone keeps what was just typed",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			await closeAll(js);
			sh(
				`mkdir -p ${dir}/blog && { [ -f ${dir}/blog/index.html ] || echo "<h1>Blog</h1>" > ${dir}/blog/index.html; }`,
			);
			const overlay = sh("cmd overlay list android").match(
				/\[ \] (\S*navbar\S*)/,
			)?.[1];
			if (!overlay) return { skipped: "this phone has no other theme" };
			await js(SERVE, PORT);
			await js(
				`window.oldPage = true;
				await acode.require("openFile")(data + "/blog/index.html", { render: true });
				await sleep(1000);
				editorManager.editor.dispatch({ changes: { from: 0, insert: "<!-- typed last -->\\n" } });
				return 1;`,
				uri,
			);
			sh(`cmd overlay enable --user current ${overlay}`);
			try {
				// Longer than the old page may take to go.
				await kite.sleep(5000);
				await kite.connect();
				await started(js);
				const isNew = await js("window.oldPage !== true");
				if (!isNew) return { skipped: `${overlay} needs no new window` };
				const text = await js(
					"return await until(() => editorManager.files.find((f) => f.uri?.endsWith('/blog/index.html'))?.session?.doc?.toString(), 30000)",
				);
				const shot = kite.shot("new-window");
				if (!text.startsWith("<!-- typed last -->"))
					throw new Error(`the text is gone: ${text.slice(0, 80)}`);
				return { overlay, kept: true, samePort: await js(SERVE, PORT), shot };
			} finally {
				sh(`cmd overlay disable --user current ${overlay}`);
				await kite.sleep(5000);
				await kite.connect();
				await started(js);
			}
		},
	},
	{
		id: "LIFE-8",
		title: "Kite stays open when Google Play services restarts for an update",
		async run(kite) {
			const { js, sh, APP } = kite;
			const app = `${APP}/com.foxdebug.acode.MainActivity`;
			// Android ends every app that holds a provider of an app that ends.
			sh(`am force-stop ${APP}`);
			const held = sh(
				`am start -n ${app} >/dev/null; for i in $(seq 40); do dumpsys activity providers | grep -E "ContentProviderRecord|-> .*${APP}" | grep -B1 -- "-> " | grep -A1 "google.android.gms"; sleep 0.2; done`,
				{ timeout: 90000 },
			);
			await kite.connect();
			await started(js);
			const pid = sh(`pidof ${APP}`);
			sh("am force-stop com.google.android.gms");
			await kite.sleep(4000);
			const evidence = {
				held: [...new Set(held.split("\n").map(plain).filter(Boolean))],
				stayedOpen: sh(`pidof ${APP} || true`) === pid,
			};
			if (!evidence.stayedOpen) {
				sh(`am start -W -n ${app}`);
				await kite.connect();
				await started(js);
			}
			if (evidence.held.length || !evidence.stayedOpen)
				throw new Error(JSON.stringify(evidence));
			return evidence;
		},
	},
	{
		id: "LIFE-9",
		title: "Kite loads again every time, also while the phone is busy",
		seconds: 420,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(`dd if=/dev/zero of=${dir}/heavy.bin bs=1048576 count=6 2>/dev/null`);
			const stuck = [];
			const seconds = [];
			for (let n = 0; n < 10; n++) {
				const began = Date.now();
				// Long answers keep Android's main thread busy while the next page
				// makes its first calls. Android then tells of its start too late.
				await js(
					`window.lastPage = true;
					const file = acode.require("fs")(data.uri + "/heavy.bin");
					for (let i = 0; i < 24; i++) file.readFile().catch(() => {});
					setTimeout(() => location.reload(), data.wait);
					return 1;`,
					{ uri, wait: 100 + n * 150 },
				);
				await kite.sleep(1500);
				const waits = await loadedAgain(kite);
				if (waits) stuck.push({ n, waits });
				seconds.push(Math.round((Date.now() - began) / 1000));
			}
			sh(`rm -f ${dir}/heavy.bin`);
			await started(js);
			if (stuck.length) throw new Error(JSON.stringify({ stuck, seconds }));
			return { reloads: seconds.length, seconds };
		},
	},
];

/** Waits for the page after a reload: null, or what it still waits for. */
async function loadedAgain({ js, sleep }) {
	const isThere = `!window.lastPage && !!window.acode && !!$("#root header") && !document.body.matches(".loading, .splash")`;
	for (let i = 0; i < 40; i++) {
		if (await js(isThere).catch(() => false)) return null;
		await sleep(700);
	}
	return js("Bridge.pendingCalls().map((it) => it.name)");
}

/** A line of dumpsys without what differs each time. */
function plain(line) {
	return line
		.trim()
		.replace(/\b[0-9a-f]{5,8} /g, "")
		.replace(/ \+\S+$/, "");
}
