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
			const { js, sh, uri } = kite;
			await closeAll(js);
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
];
