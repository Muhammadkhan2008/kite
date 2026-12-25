// Small things several checks do in the app.
const HOST = process.env.PROVIDER_HOST || "http://10.0.2.2:8791";

module.exports = {
	started,
	closeAll,
	openFolder,
	dismiss,
	answer,
	find,
	ask,
	atRest,
	checkSaved,
	says,
	scene,
	useProvider,
};

/** Waits until the start is over: a slow phone shows the splash for a while. */
async function started(js) {
	await js(
		`await until(() => window.acode && $("#root header") && !document.body.matches(".loading, .splash"), 90000);
		await sleep(2500);
		return 1;`,
		null,
		100,
	);
}

/** Closes pages, menus and dialogs, one step back at a time. */
async function closeAll(js) {
	await js(
		`const stack = acode.require("actionStack");
		// A box that says "Loading" cannot be closed: what it waits for comes first.
		await until(() => !$("#__loader"), 30000).catch(() => {});
		for (let i = 0; i < 12 && stack.length; i++) { stack.pop(); await sleep(350); }
		return 1`,
	);
}

/** Makes this test project the only open folder, and the one Kite works in. */
async function openFolder({ js, uri }, name) {
	await js(
		`for (const it of [...addedFolder]) it.remove?.();
		await acode.require("openfolder")(data.uri, { name: data.name });
		localStorage.removeItem("kite.project");
		await sleep(1200);
		return 1;`,
		{ uri: `${uri}/${name}`, name },
	);
}

/** Fails when a saved setting is only the word for "nothing there". */
async function checkSaved(js) {
	const wrong = await js(
		`return Object.keys(localStorage).filter((key) => ["undefined", "NaN", "[object Object]"].includes(localStorage[key]));`,
	);
	if (wrong.length) throw new Error(`saved as "undefined": ${wrong}`);
}

/** Cancels an open question, for example the one about updates. */
async function dismiss(js) {
	return js(
		`await sleep(500);
		const box = $$(".prompt:not(.hide)").at(-1);
		if (!box) return "";
		const text = box.innerText.replace(/\\n+/g, " | ");
		const cancel = $$(".prompt:not(.hide) button").find((it) => /^cancel$/i.test(it.innerText.trim()));
		cancel?.click();
		await sleep(600);
		return text;`,
	);
}

/** Fills in the open prompt and confirms it. */
async function answer(js, value) {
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

/** Opens the "find file" list and types a name; gives back its rows. */
async function find(js, name) {
	return js(
		`acode.exec("find-file");
		const input = await until(() => $("#palette input"), 10000);
		await sleep(1500);
		input.value = data;
		input.dispatchEvent(new Event("input", { bubbles: true }));
		await sleep(1500);
		return $$("#hints li").filter((it) => it.offsetParent).map((it) => it.innerText.replace(/\\n+/g, " | "));`,
		name,
	);
}

/** Gives the agent a task, as the user would. */
async function ask(js, text) {
	await js(
		`if (!$(".ai-input")?.offsetParent) { acode.exec("ai-chat"); await until(() => $(".ai-input")?.offsetParent); }
		const input = $(".ai-input");
		input.value = data;
		input.dispatchEvent(new Event("input", { bubbles: true }));
		$(".ai-send").click();
		return 1;`,
		text,
	);
}

/** No task, question or half-written message of an earlier check is left. */
async function atRest(js) {
	await js(
		`acode.exec("ai-chat");
		const input = await until(() => $(".ai-input")?.offsetParent && $(".ai-input"), 10000);
		if (!$(".ai-stop").hidden) $(".ai-stop").click();
		await until(() => $(".ai-stop").hidden, 15000);
		input.value = "";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		return 1;`,
	);
}

/** Waits for this text in the agent's chat; gives back the whole chat. */
async function says(js, text, limit = 60000) {
	return js(
		`return await until(() => { const chat = $(".ai-messages").innerText; return chat.includes(data) && chat; }, ${limit});`,
		text,
		limit / 1000 + 10,
	);
}

/** The scripted provider, with this say over commands and edits. */
async function useProvider(js, permissionMode = "edits") {
	await js(
		`const settings = acode.require("settings");
		const { ai } = settings.value;
		settings.value.ai = { ...ai, enabled: true, provider: "custom", permissionMode: data.permissionMode, baseUrls: { ...ai.baseUrls, custom: data.url }, models: { ...ai.models, custom: "test-model" } };
		await settings.update(false);
		return 1;`,
		{ url: `${HOST}/v1`, permissionMode },
	);
}

/** What is on the screen: it tells why a check failed. */
async function scene(js) {
	return js(`return {
		pages: $$("wc-page:not(#root)").map((it) => it.querySelector("header")?.innerText.trim()),
		prompts: $$(".prompt, .alert").map((it) => it.innerText.slice(0, 200)),
		file: editorManager.activeFile?.name,
		chat: $(".ai-messages")?.innerText.slice(-600),
	};`);
}
