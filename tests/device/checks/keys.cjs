// Shortcut buttons, search bar, menus and the Back key, with a real finger.
const { closeAll, dismiss } = require("../app.cjs");
const LEFT = '#quick-tools [data-id="left-arrow-key"]';
const TAB = '#quick-tools [data-id="tab-key"]';
const HEAD = "editorManager.editor.state.selection.main.head";
const LENGTH = "editorManager.editor.state.doc.length";
const MENUS = "$$('.context-menu:not(.hide)').length";
const MESSAGES = ".prompt.alert:not(.hide)";

module.exports = [
	{
		id: "KEYS-1",
		title: "A held shortcut button stops when the finger is lifted",
		async run(kite) {
			const { js } = kite;
			const answer = {};
			for (const mode of ["click", "touch"]) {
				await use(js, mode);
				await dismiss(js);
				const before = await js(HEAD);
				await kite.hold(LEFT, 1500);
				const released = await js(HEAD);
				await kite.sleep(2000);
				const later = await js(HEAD);
				const length = await js(LENGTH);
				await kite.hold(TAB, 1500);
				await kite.sleep(1500);
				answer[mode] = {
					movedWhileHeld: before - released,
					movedAfterwards: released - later,
					typedByHeldTab: (await js(LENGTH)) - length,
				};
			}
			answer.shot = kite.shot("shortcut-buttons");
			await closeAll(js);
			for (const mode of ["click", "touch"]) {
				const { movedWhileHeld, movedAfterwards, typedByHeldTab } =
					answer[mode];
				if (movedWhileHeld < 2 || movedAfterwards > 1 || typedByHeldTab)
					throw new Error(JSON.stringify(answer));
			}
			return answer;
		},
	},
	{
		id: "KEYS-2",
		title: "Kite knows when the keyboard opens and closes, also sideways",
		async run(kite) {
			const { js, sh } = kite;
			await use(js, "touch");
			const answer = {};
			for (const [name, rotation] of [
				["upright", 0],
				["sideways", 1],
			]) {
				sh("settings put system accelerometer_rotation 0");
				sh(`settings put system user_rotation ${rotation}`);
				await kite.sleep(4000);
				await kite.connect();
				await kite.tap(".editor-container .cm-content");
				await kite.until(kite.keyboardShown, 10000);
				await kite.sleep(1500);
				const open = await configuration(js);
				const shot = kite.shot(`keyboard-${name}`);
				sh("input keyevent 4");
				await kite.sleep(1500);
				answer[name] = { open, closed: await configuration(js), shot };
			}
			sh("settings put system user_rotation 0");
			await kite.sleep(4000);
			await kite.connect();
			await closeAll(js);
			for (const { open, closed } of [answer.upright, answer.sideways]) {
				if (open.keyboardHeight < 200 || closed.keyboardHeight !== 0)
					throw new Error(JSON.stringify(answer));
			}
			return answer;
		},
	},
	{
		id: "FIND-1",
		title: "The search bar finds a path with backslashes and counts right",
		async run(kite) {
			const { js } = kite;
			await js(
				`acode.newEditorFile("paths.txt", { text: "C:\\\\new\\\\table\\n".repeat(3) }); await sleep(800);
				acode.exec("replace");
				const find = await until(() => $("#search_row1 input")?.offsetParent && $("#search_row1 input"), 10000);
				find.value = data; find.dispatchEvent(new Event("input", { bubbles: true })); await sleep(500); return 1;`,
				"C:\\new\\table",
			);
			await dismiss(js);
			const seen = [];
			const read = async () =>
				seen.push(await js("$('.search-status').textContent"));
			await read();
			for (let i = 0; i < 3; i++) {
				await kite.tap("#search_row1 [data-id=search-next]");
				await read();
			}
			const shot = kite.shot("search-bar");
			await closeAll(js);
			const answer = { seen, shot };
			if (
				new Set(seen).size !== 3 ||
				!seen.every((it) => /^[123]of3$/.test(it))
			)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "MENU-1",
		title: "The tap that closes a menu does not press what is below it",
		async run(kite) {
			const { js } = kite;
			await dismiss(js);
			await js(`window.belowMenu = 0;
				document.body.append(tag("button", { id: "below-menu", onclick: () => { belowMenu += 1; },
					style: { position: "absolute", left: "20px", top: "50%", width: "120px", height: "60px", zIndex: 1 } }));
				return 1;`);
			await kite.hold("#below-menu", 200);
			await kite.sleep(600);
			const withoutMenu = await js("window.belowMenu");
			await kite.tap("header .more_vert");
			await kite.until(() => js(MENUS), 8000);
			const shot = kite.shot("menu-open");
			await kite.hold("#below-menu", 200);
			await kite.sleep(800);
			const answer = {
				withoutMenu,
				throughMenu: (await js("window.belowMenu")) - withoutMenu,
				menusOpen: await js(MENUS),
				shot,
			};
			await js(`$("#below-menu").outerHTML = ""; return 1;`);
			if (withoutMenu !== 1 || answer.throughMenu || answer.menusOpen)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "BACK-1",
		title: "Android's Back key closes the message that is still open",
		async run(kite) {
			const { js, sh } = kite;
			await dismiss(js);
			await js(`window.told = [];
				acode.alert("Below", "one", () => told.push("one"));
				acode.alert("Above", "two", () => told.push("two")); return 1;`);
			await kite.sleep(600);
			await js(`$$("${MESSAGES} button").pop().click(); return 1;`);
			await kite.sleep(600);
			const shot = kite.shot("message-below");
			sh("input keyevent 4");
			await kite.sleep(1000);
			const answer = {
				open: await js(`$$("${MESSAGES}").length`),
				told: await js("window.told"),
				shot,
			};
			if (answer.open || answer.told.join() !== "two,one")
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
];

/** Kite with a line to move in, and the buttons in this mode. */
function use(js, mode) {
	return js(
		`await acode.require("settings").update({ quickToolsTriggerMode: data, quickTools: 2 }, false);
		acode.newEditorFile("keys-" + data + ".txt", { text: "x".repeat(300) }); await sleep(800);
		const view = editorManager.editor; view.focus(); view.dispatch({ selection: { anchor: 300 } });
		await sleep(800); return 1;`,
		mode,
	);
}

function configuration(js) {
	return js(
		`return await new Promise((ok, no) => Bridge.exec((it) => ok({ keyboardHeight: it.keyboardHeight, hardKeyboardHidden: it.hardKeyboardHidden, page: innerHeight }), no, "System", "get-configuration", []));`,
	);
}
