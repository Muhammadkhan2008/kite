// Tabs that were closed come back, by finger and by keyboard.
const { closeAll } = require("../app.cjs");
const LINES = 300;
const LINE = 212;
const TAB = ".open-file-list .tile.active, .editor-pane-tabs .tile.active";
const CTRL_SHIFT_T = "input keycombination 113 59 48";
const KEYS_FROM = 33;

module.exports = [
	{
		id: "TAB-1",
		title: "A closed tab comes back from the tab's menu, at the same line",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(
				`mkdir -p ${dir}/tabs; seq -f 'line %g' ${LINES} > ${dir}/tabs/long.txt; echo gone > ${dir}/tabs/gone.txt; echo stays > ${dir}/tabs/stays.txt`,
			);
			await closeAll(js);
			for (const name of ["stays.txt", "gone.txt", "long.txt"]) {
				await js(
					`await acode.require("openFile")(data, { render: true });
					return await until(() => editorManager.activeFile.uri === data && editorManager.activeFile.loaded, 20000) && 1;`,
					`${uri}/tabs/${name}`,
				);
			}
			await js(
				`editorManager.editor.gotoLine(data, 3);
				await sleep(1000);
				return 1;`,
				LINE,
			);
			const before = await readAt(js);
			await js(
				`acode.exec("close-current-tab");
				await until(() => editorManager.activeFile.filename === "gone.txt", 8000);
				acode.exec("close-current-tab");
				await until(() => editorManager.activeFile.filename === "stays.txt", 8000);
				return 1;`,
			);
			// The one closed last is deleted meanwhile: Kite passes it over.
			sh(`rm ${dir}/tabs/gone.txt`);
			await kite.hold(TAB, 1200);
			await js(
				`return await until(() => $('[action="reopen-closed-tab"]'), 8000) && 1`,
			);
			await kite.sleep(1000);
			const shots = [kite.shot("tab-menu")];
			await kite.tap('[action="reopen-closed-tab"]');
			const after = await reopened(js);
			shots.push(kite.shot("tab-reopened"));
			const seen = { before, after, shots };
			if (Number(sh("getprop ro.build.version.sdk")) >= KEYS_FROM) {
				await js(
					`acode.exec("close-current-tab");
					return await until(() => editorManager.activeFile.filename === "stays.txt", 8000) && 1;`,
				);
				await kite.tap(".editor-container .cm-line");
				sh(CTRL_SHIFT_T);
				seen.byKeys = await reopened(js);
			}
			for (const place of [after, seen.byKeys || after]) {
				if (place.row !== before.row || !place.isVisible)
					throw new Error(JSON.stringify(seen));
			}
			return seen;
		},
	},
];

async function reopened(js) {
	await js(
		`return await until(() => editorManager.activeFile.filename === "long.txt" && editorManager.activeFile.loaded, 15000) && 1`,
	);
	await js("await sleep(1200); return 1");
	return readAt(js);
}

/** The cursor's line, and whether it can be seen. */
function readAt(js) {
	return js(
		`const view = editorManager.editor;
		const { head } = view.state.selection.main;
		const at = view.coordsAtPos(head);
		const box = view.scrollDOM.getBoundingClientRect();
		return {
			row: view.state.doc.lineAt(head).number,
			top: Math.round(view.scrollDOM.scrollTop),
			isVisible: !!at && at.top >= box.top && at.bottom <= box.bottom,
		};`,
	);
}
