// What survives when Android ends the app.
const { ask, checkSaved, closeAll, says, started } = require("../app.cjs");
const { editorColor } = require("./extensions.cjs");
const START = "am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity";

module.exports = [
	{
		id: "LIFE-1",
		title: "Unsaved text and settings survive a killed app",
		seconds: 150,
		async run(kite) {
			const { js, sh, uri, APP } = kite;
			await closeAll(js);
			await js(
				`await acode.require("openFile")(data + "/blog/index.html", { render: true });
				await sleep(1000);
				editorManager.editor.dispatch({ changes: { from: 0, insert: "<!-- not saved -->\\n" } });
				await sleep(2500);
				return 1;`,
				uri,
			);
			sh("input keyevent 3");
			await kite.sleep(2500);
			sh(`am force-stop ${APP}`);
			await kite.sleep(1500);
			sh(START);
			await kite.connect();
			await started(js);
			const text = await js(
				"return await until(() => { const it = editorManager.files.find((f) => f.uri?.endsWith('/blog/index.html')); return it?.session?.doc?.toString(); }, 30000)",
			);
			const provider = await js(
				"acode.require('settings').value.ai?.provider || ''",
			);
			const onDisk = sh("cat /sdcard/Kite-check/blog/index.html");
			const shot = kite.shot("after-kill");
			if (!text.startsWith("<!-- not saved -->"))
				throw new Error(`unsaved text is gone: ${text.slice(0, 80)}`);
			if (onDisk.includes("not saved")) throw new Error("it was written");
			await checkSaved(js);
			return { unsavedKept: true, provider, shot };
		},
	},
	{
		id: "LIFE-4",
		title: "The agent's chat and its Undo are back after a killed app",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, provider, APP } = kite;
			if (!provider.requests.length)
				return { skipped: "no provider was set up" };
			provider.play([
				{
					text: "I write the note. ",
					tool: "write_file",
					args: { path: "note.txt", content: "from the agent\n" },
				},
				{ text: "The note is written." },
			]);
			await ask(js, "Write a note");
			await says(js, "The note is written.");
			await kite.sleep(2500);
			sh(`am force-stop ${APP}`);
			await kite.sleep(1500);
			sh(START);
			await kite.connect();
			await started(js);
			await js("acode.exec('ai-chat'); return 1");
			const text = await says(js, "The note is written.");
			const shot = kite.shot("chat-after-kill");
			if (!text.includes("Write a note"))
				throw new Error(`the question is gone: ${text.slice(0, 120)}`);
			const file = `${dir}/shop/note.txt`;
			const written = sh(`cat ${file}`);
			await js(
				"$$('.ai-change-btn').filter((it) => it.innerText.trim() === 'Undo').at(-1).click(); await sleep(2000); return 1",
			);
			const left = sh(`ls ${dir}/shop`);
			if (left.includes("note.txt"))
				throw new Error(`Undo left the file: ${left}`);
			return { chatKept: true, written, undone: true, shot };
		},
	},
	{
		id: "LIFE-2",
		title: "The API key still works after the restart",
		async run(kite) {
			const { js, provider } = kite;
			if (!provider.requests.length)
				return { skipped: "no provider was set up" };
			provider.play([{ text: "Still here." }]);
			await ask(js, "Hello");
			await says(js, "Still here.");
			const signedIn = provider.requests.at(-1).key;
			if (!signedIn) throw new Error("the request had no key");
			return { requestHadTheKey: true };
		},
	},
	{
		id: "LIFE-3",
		title: "An installed theme is still used after the restart",
		async run(kite) {
			const { js } = kite;
			const theme = await js("acode.require('settings').value.editorTheme");
			const background = await editorColor(js);
			if (theme !== "kite-matcha" || background !== "rgb(26, 32, 27)")
				throw new Error(JSON.stringify({ theme, background }));
			return { theme, background, shot: kite.shot("matcha-after-restart") };
		},
	},
	{
		id: "LIFE-7",
		title: "Text typed into a file from another app survives a killed app",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, APP } = kite;
			const file = `${dir}/shared-note.txt`;
			const text = `return await until(() => { const it = editorManager.files.find((f) => f.filename === "shared-note.txt" && f.loaded); return it?.session.doc.toString(); }, 30000);`;
			sh(`echo "from another app" > ${file}`);
			sh(
				`${START} -a android.intent.action.VIEW -t text/plain -d file://${file}`,
			);
			await js(text);
			await js(
				`editorManager.editor.dispatch({ changes: { from: 0, insert: "typed in Kite\\n" } });
				await sleep(2500);
				return 1;`,
			);
			sh("input keyevent 3");
			await kite.sleep(2500);
			sh(`am force-stop ${APP}`);
			await kite.sleep(1500);
			sh(START);
			await kite.connect();
			await started(js);
			const kept = await js(text);
			const shot = kite.shot("other-app-after-kill");
			await js(
				`const it = editorManager.files.find((f) => f.filename === "shared-note.txt");
				it.makeActive();
				await it.save();
				await it.remove(true);
				return 1;`,
			);
			const onDisk = sh(`cat ${file}`);
			if (
				kept !== "typed in Kite\nfrom another app\n" ||
				kept !== `${onDisk}\n`
			)
				throw new Error(JSON.stringify({ kept, onDisk }));
			return { kept, onDisk, shot };
		},
	},
];
