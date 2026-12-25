// What the first recordings from a real phone showed. The last check takes
// the storage permission away and gives it back in Android's own settings.
const {
	ask,
	closeAll,
	openFolder,
	says,
	started,
	useProvider,
} = require("../app.cjs");
const {
	bottomBar,
	film,
	press,
	screenText,
	typeText,
} = require("../shade.cjs");
const { type, content } = require("../shell.cjs");
const { openStore, install, editorColor } = require("./extensions.cjs");
const START = "am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity";
const TEXT = "editorManager.editor.state.doc.toString()";
const SCALES = [
	"window_animation_scale",
	"transition_animation_scale",
	"animator_duration_scale",
];

module.exports = [
	{
		id: "PHONE-1",
		title: "A tap on Emmet's preview inserts the page and the keyboard stays",
		async run(kite) {
			const { js, sh } = kite;
			await closeAll(js);
			await js(
				"acode.newEditorFile('new-page.html', { text: '' }); await sleep(1000); return 1",
			);
			await kite.tap(".editor-container .cm-content");
			await kite.until(kite.keyboardShown, 10000);
			typeText(kite, "!");
			await js("return await until(() => $('.emmet-preview'), 10000) && 1");
			await kite.sleep(800);
			const shots = [kite.shot("emmet-preview")];
			await kite.tap(".emmet-preview");
			await kite.sleep(600);
			const inserted = await js(TEXT);
			typeText(kite, "Hello");
			await kite.sleep(1000);
			const typed = await js(TEXT);
			const keyboard = kite.keyboardShown();
			shots.push(kite.shot("emmet-inserted"));
			if (keyboard) sh("input keyevent 4");
			const seen = { inserted, typed, keyboard, shots };
			if (
				!/<!DOCTYPE html>/i.test(inserted) ||
				!typed.includes("Hello") ||
				!keyboard
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "PHONE-2",
		title: "Use this theme on a theme's own page changes the editor",
		seconds: 120,
		async run(kite) {
			const { js } = kite;
			await openStore(js);
			await install(js, "Harbor");
			const before = await editorColor(js);
			await js(
				"const item = $$('.ext-item').find((it) => it.innerText.includes('Harbor')); item.click(); return await until(() => $('[data-type=theme]')?.offsetParent, 15000) && 1",
			);
			await kite.sleep(800);
			const shots = [kite.shot("theme-button")];
			await kite.tap("[data-type=theme]");
			await kite.sleep(800);
			const says = await js("$('[data-type=theme]').innerText.trim()");
			await closeAll(js);
			const after = await editorColor(js);
			shots.push(kite.shot("theme-used"));
			await js(
				"acode.require('settings').update({ editorTheme: 'kite-matcha' }, false); editorManager.editor.setTheme('kite-matcha'); return 1",
			);
			if (before === after || says !== "In use")
				throw new Error(JSON.stringify({ before, after, says }));
			return { before, after, says, shots };
		},
	},
	{
		id: "PHONE-3",
		title: "kite-home copies a project to where links work",
		seconds: 100,
		async run(kite) {
			const { dir, js } = kite;
			await closeAll(js);
			const file = `${dir}/home.txt`;
			await type(
				kite,
				`cd ${dir}/shop; ln -s a b 2>/dev/null && echo linked > ${file} || echo no-links > ${file}; kite-home; (ln -s index.html link.html && cat link.html | head -n 1; pwd; echo end) >> ${file}`,
			);
			const said = await content(kite, file, 60000);
			await kite.sleep(2500);
			const folders = await js("addedFolder.map((it) => it.url || it.title)");
			const shot = kite.shot("kite-home");
			const seen = { said, folders, shot };
			if (
				said[0] !== "no-links" ||
				said.length !== 3 ||
				!/\/shop(-\d+)?$/.test(said[2])
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "PHONE-4",
		title: "A command whose package is missing runs after the package came",
		seconds: 150,
		async run(kite) {
			const { dir, js } = kite;
			const file = `${dir}/tree.txt`;
			await type(
				kite,
				`cd ${dir}/shop; tree --version; echo "code $?" > ${file}; echo end >> ${file}`,
			);
			await kite.sleep(9000);
			const asked = kite.shot("package-question");
			await js(
				"$('.kite-panel-session:not([hidden]) .xterm-helper-textarea').focus(); return 1",
			);
			typeText(kite, "y");
			kite.sh("input keyevent 66");
			const said = await content(kite, file, 90000);
			const shot = kite.shot("package-installed");
			if (said[0] !== "code 0")
				throw new Error(JSON.stringify({ said, asked, shot }));
			return { said, shots: [asked, shot] };
		},
	},
	{
		id: "PHONE-7",
		title: "Android's own buttons can be seen below Kite, also after a dialog",
		async run(kite) {
			const { js, sh } = kite;
			await closeAll(js);
			if (kite.keyboardShown()) sh("input keyevent 4");
			await kite.sleep(1500);
			const answer = { page: bottomBar(kite) };
			await js("acode.alert('One', 'two'); await sleep(1200); return 1");
			answer.dialog = bottomBar(kite);
			await closeAll(js);
			await kite.sleep(1200);
			answer.afterDialog = bottomBar(kite);
			sh("input keyevent 3");
			await kite.sleep(1500);
			sh(START);
			await kite.sleep(2500);
			answer.cameBack = bottomBar(kite);
			answer.shot = kite.shot("bottom-bar");
			const isSeen = ({ darkest, lightest, most }) =>
				Math.max(most - darkest, lightest - most) > 90;
			if (![answer.page, answer.afterDialog, answer.cameBack].every(isSeen)) {
				answer.window = sh(
					"dumpsys window windows | grep -E 'Window #|ystemUiVis|ppearance|navigationBarColor' | head -60; dumpsys window policy | grep -iE 'light|nav|ppearance|SystemUi' | head -30",
				);
				throw new Error(JSON.stringify(answer));
			}
			return answer;
		},
	},
	{
		id: "PHONE-5",
		title: "The start and the keyboard on film, with Android's animations on",
		seconds: 100,
		async run(kite) {
			const { js, sh, APP } = kite;
			await closeAll(js);
			for (const it of SCALES) sh(`settings put global ${it} 1`);
			try {
				await js(
					"acode.newEditorFile('film.txt', { text: 'text\\n'.repeat(80) }); await sleep(1200); return 1",
				);
				const keyboard = await film(kite, "keyboard", 10, async () => {
					await kite.tap(".editor-container .cm-content");
					await kite.sleep(2500);
					sh("input keyevent 4");
				});
				sh(`am force-stop ${APP}`);
				await kite.sleep(2000);
				const start = await film(kite, "start", 12, () => sh(START));
				await kite.connect();
				await started(js);
				return { films: [keyboard.film, start.film] };
			} finally {
				for (const it of SCALES) sh(`settings put global ${it} 0`);
			}
		},
	},
	{
		id: "PHONE-6",
		title:
			"The agent asks for All files access when a command needs it, and goes on",
		seconds: 200,
		async run(kite) {
			const { js, sh, dir, provider, APP } = kite;
			await closeAll(js);
			await openFolder(kite, "shop");
			await useProvider(js, "auto");
			const mode = (value) =>
				sh(`appops set ${APP} MANAGE_EXTERNAL_STORAGE ${value}`);
			try {
				mode("deny");
				await kite.sleep(1500);
				sh(`am force-stop ${APP}`);
				await kite.sleep(1500);
				sh(START);
				await kite.connect();
				await started(js);
				await closeAll(js);
				await js(
					"if (!addedFolder.length) await acode.require('openfolder')(data, { name: 'shop' }); await sleep(1500); return 1",
					`${kite.uri}/shop`,
				);
				await closeAll(js);
				provider.play([
					{
						tool: "run_command",
						args: { command: "echo allowed > allowed.txt && cat allowed.txt" },
					},
					{ text: "The file is there." },
				]);
				await ask(js, "Make allowed.txt");
				await js(
					"return await until(() => $('.tool-card.storage .allow'), 40000) && 1",
				);
				await kite.sleep(600);
				const shots = [kite.shot("storage-card")];
				await kite.tap(".tool-card.storage .allow");
				await kite.sleep(3000);
				const setting = screenText(kite);
				shots.push(kite.shot("storage-setting"));
				const label = setting.match(
					/Allow access to manage all files|Allow management of all files/,
				)?.[0];
				if (!label) throw new Error(`Android shows: ${setting}`);
				await press(kite, label);
				sh("input keyevent 4");
				await says(js, "The file is there.", 40000);
				const card = await js(
					"$('.tool-card.storage')?.innerText.replace(/\\n+/g, ' | ')",
				);
				const file = sh(`cat ${dir}/shop/allowed.txt`);
				shots.push(kite.shot("storage-allowed"));
				const seen = { setting: setting.slice(0, 200), card, file, shots };
				if (file !== "allowed") throw new Error(JSON.stringify(seen));
				return seen;
			} finally {
				mode("allow");
			}
		},
	},
];
