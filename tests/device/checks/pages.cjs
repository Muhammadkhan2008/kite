// Every page opens without errors and fits, also with large text and rotated.
const { closeAll, started } = require("../app.cjs");
const PAGES = [
	"settings",
	"ai-settings",
	"ai-cloud",
	"offline-ai",
	"about",
	"help",
	"problems",
	"file_browser",
	"dev-tools",
	"builtin-extensions",
];
const TITLES = `return $$("wc-page:not(#root)").map((it) => it.querySelector("header")?.innerText.trim() || "?");`;
/** Elements that the code hides and the styles show all the same. */
const SHOWN = `return $$("[hidden]").filter((it) => getComputedStyle(it).display !== "none").map((it) => it.className || it.tagName);`;
/** A heading of the content that stays on the screen, over what scrolls under it. */
const STUCK = `return $$("wc-page header:not(.tile)").filter((it) => getComputedStyle(it).position === "sticky").map((it) => it.className || it.innerText);`;
const WIDER = `
	const wide = $$("body *").filter((it) => it.offsetParent && it.getBoundingClientRect().right > innerWidth + 2 && !it.closest(".kite-panel-tabs, .open-file-list, .cm-editor, pre, .xterm, #quick-tools, footer, .scroll-x"));
	return wide.slice(0, 5).map((it) => [it.tagName, it.className, it.textContent.trim().slice(0, 30), it.parentElement.className].join(" | "));`;

module.exports = [
	{
		id: "UI-1",
		title: "Every page opens and fits the screen",
		seconds: 200,
		run: (kite) => visit(kite, ""),
	},
	{
		id: "UI-2",
		title: "Every page fits with large text (1.3)",
		seconds: 240,
		async run(kite) {
			kite.sh("settings put system font_scale 1.3");
			await kite.sleep(4000);
			await kite.connect();
			await ready(kite);
			try {
				return await visit(kite, "large-");
			} finally {
				kite.sh("settings put system font_scale 1.0");
				await kite.sleep(4000);
				await kite.connect();
				await ready(kite);
			}
		},
	},
	{
		id: "UI-3",
		title: "Rotates and comes back",
		async run(kite) {
			const { sh, js } = kite;
			await closeAll(js);
			const text = "editorManager.activeFile.session?.doc.toString().length";
			const before = await js(text);
			sh("settings put system accelerometer_rotation 0");
			sh("settings put system user_rotation 1");
			await kite.sleep(4000);
			await kite.connect();
			await ready(kite);
			const wide = await js("[innerWidth, innerHeight]");
			const shot = kite.shot("landscape");
			sh("settings put system user_rotation 0");
			await kite.sleep(4000);
			await kite.connect();
			await ready(kite);
			const after = await js(text);
			if (wide[0] < wide[1] || before !== after)
				throw new Error(JSON.stringify({ wide, before, after }));
			return { wide, sameText: true, shot };
		},
	},
	{
		id: "UI-4",
		title: "Kite Cloud page reads the state of the live server",
		seconds: 150,
		async run(kite) {
			const { js } = kite;
			await js("acode.exec('open', 'ai-cloud'); return 1");
			await kite.sleep(60000);
			const said = await js(
				"$$('.main, .cloud-plans').filter((it) => it.offsetParent).at(-1).innerText.slice(0, 600)",
			);
			const shot = kite.shot("kite-cloud");
			await closeAll(js);
			return { said, shot };
		},
	},
];

async function ready({ js }) {
	await started(js);
}

async function visit(kite, prefix) {
	const { js } = kite;
	const tooWide = {};
	const opened = {};
	const shots = [];
	for (const page of PAGES) {
		await js(
			"acode.exec('open', data); await until(() => $('wc-page:not(#root)'), 15000).catch(() => 0); await sleep(1500); return 1",
			page,
		);
		const titles = await js(TITLES);
		if (titles.length !== 1)
			throw new Error(`${page}: ${titles.length} pages are open: ${titles}`);
		opened[page] = titles[0];
		const wide = await js(WIDER);
		if (wide.length) tooWide[page] = wide;
		const shown = await js(SHOWN);
		if (shown.length) throw new Error(`${page}: hidden but shown: ${shown}`);
		const stuck = await js(STUCK);
		if (stuck.length) throw new Error(`${page}: does not scroll: ${stuck}`);
		shots.push(kite.shot(`${prefix}${page}`));
		await closeAll(js);
	}
	if (Object.keys(tooWide).length) throw new Error(JSON.stringify(tooWide));
	return { opened, shots };
}
