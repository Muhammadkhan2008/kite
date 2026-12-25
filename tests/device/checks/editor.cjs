// Files in the editor: a closed tab, a file's own indentation, other writers.
const { atRest, closeAll, openFolder, useProvider } = require("../app.cjs");
const { typeText } = require("../shade.cjs");
const LINES = 300;
const LINE = 212;
const TAB = ".open-file-list .tile.active, .editor-pane-tabs .tile.active";
const TAB_KEY = '#quick-tools [data-id="tab-key"]';
const CTRL_SHIFT_T = "input keycombination 113 59 48";
const KEYS_FROM = 33;

module.exports = [
	{
		id: "TABS-1",
		title: "A closed tab comes back from the tab's menu, at the same line",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(
				`mkdir -p ${dir}/tabs; seq -f 'line %g' ${LINES} > ${dir}/tabs/long.txt; echo gone > ${dir}/tabs/gone.txt; echo stays > ${dir}/tabs/stays.txt`,
			);
			await closeAll(js);
			await js(
				"for (const file of [...editorManager.files]) if (file.type === 'editor') await file.remove(true, { ignorePinned: true }); return 1",
			);
			for (const name of ["stays.txt", "gone.txt", "long.txt"]) {
				await show(js, `${uri}/tabs/${name}`);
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
	{
		id: "INDENT-1",
		title: "The Tab key writes what the file is indented with",
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(
				`mkdir -p ${dir}/tabs; printf 'def a():\\n    if b:\\n        c()\\n' > ${dir}/tabs/four.py; printf 'all:\\n' > ${dir}/tabs/Makefile; printf 'a {\\n  b\\n}\\n' > ${dir}/tabs/two.css`,
			);
			await closeAll(js);
			const seen = {};
			for (const name of ["four.py", "Makefile", "two.css"]) {
				await show(js, `${uri}/tabs/${name}`);
				await kite.tap(".editor-container .cm-line");
				await js(
					"const view = editorManager.editor; view.dispatch({ selection: { anchor: view.state.doc.length } }); return 1",
				);
				await kite.tap(TAB_KEY);
				await kite.sleep(500);
				seen[name] = await js(
					"const { doc } = editorManager.editor.state; return doc.line(doc.lines).text",
				);
				await js("await editorManager.activeFile.remove(true); return 1");
			}
			const wanted = { "four.py": "    ", Makefile: "\t", "two.css": "  " };
			if (JSON.stringify(seen) !== JSON.stringify(wanted))
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "WRITE-1",
		title:
			"Words typed in the chat stay there while a program writes the open file",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(
				`mkdir -p ${dir}/tabs; seq -f 'line %g' ${LINES} > ${dir}/tabs/written.txt`,
			);
			await closeAll(js);
			await openFolder(kite, "tabs");
			await show(js, `${uri}/tabs/written.txt`);
			await js(
				`editorManager.editor.gotoLine(data, 3); await sleep(800); return 1`,
				LINE,
			);
			const before = await readAt(js);
			await useProvider(js);
			await atRest(js);
			await js("acode.exec('ai-chat'); await sleep(900); return 1");
			await kite.tap(".ai-input");
			await kite.until(kite.keyboardShown, 10000);
			typeText(kite, "one");
			sh(
				`{ echo 'a new first line'; seq -f 'line %g' ${LINES}; } > ${dir}/tabs/written.txt`,
			);
			await js(
				`return await until(() => editorManager.editor.state.doc.line(1).text === "a new first line", 20000) && 1`,
			);
			await kite.sleep(1500);
			typeText(kite, "two");
			await kite.sleep(1000);
			const seen = {
				before,
				after: await readAt(js),
				chat: await js("$('.ai-input').value"),
				lines: await js("editorManager.editor.state.doc.lines"),
				keyboard: kite.keyboardShown(),
				shots: [kite.shot("written-while-typing")],
			};
			if (
				seen.chat !== "onetwo" ||
				seen.lines !== LINES + 2 ||
				seen.after.row !== before.row + 1 ||
				!seen.keyboard
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
];

async function show(js, uri) {
	await js(
		`await acode.require("openFile")(data, { render: true });
		return await until(() => editorManager.activeFile.uri === data && editorManager.activeFile.loaded, 20000) && 1;`,
		uri,
	);
}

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
