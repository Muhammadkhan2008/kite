// What survives when Android ends the app.
const { closeAll } = require("../app.cjs");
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
			await js(
				"await until(() => window.acode && $('#root header'), 60000); return 1",
			);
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
			return { unsavedKept: true, provider, shot };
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
			await js(
				`acode.exec("ai-chat");
				const input = await until(() => $(".ai-input")?.offsetParent && $(".ai-input"));
				input.value = "Hello";
				input.dispatchEvent(new Event("input", { bubbles: true }));
				$(".ai-send").click();
				await until(() => $(".ai-messages").innerText.includes("Still here."), 40000);
				return 1;`,
			);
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
];
