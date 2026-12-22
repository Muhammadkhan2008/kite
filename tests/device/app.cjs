// Small things several checks do in the app.
module.exports = { closeAll, openFolder, dismiss, answer, find };

/** Closes pages, menus and dialogs, one step back at a time. */
async function closeAll(js) {
	await js(
		"const stack = acode.require('actionStack'); for (let i = 0; i < 6 && stack.length; i++) { stack.pop(); await sleep(350); } return 1",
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
