// Work left in the previous release, which an update has to keep.
const {
	ask,
	checkSaved,
	dismiss,
	openFolder,
	says,
	started,
} = require("./app.cjs");
const DIR = "/sdcard/Kite-check";
const URI = "file:///storage/emulated/0/Kite-check";
const PROVIDER_PORT = 8791;
const KEY = "update-check-key-0123456789";
const DRAFT = "typed before the update";

module.exports = { PROVIDER_PORT, makeProject, leave, find };

function makeProject(sh) {
	sh(
		`mkdir -p ${DIR}/upgrade && echo "on disk" > ${DIR}/upgrade/draft.txt && echo "saved" > ${DIR}/upgrade/saved.txt`,
	);
}

/** An open project, unsaved text, a changed setting and an API key. */
async function leave({ connect, js }) {
	await connect();
	await started(js);
	const question = await dismiss(js);
	await openFolder({ js, uri: URI }, "upgrade");
	await js(
		`const open = acode.require("openFile");
		await open(data.uri + "/saved.txt", { render: true });
		await open(data.uri + "/draft.txt", { render: true });
		await sleep(1500);
		editorManager.editor.dispatch({ changes: { from: 0, insert: data.draft + "\\n" } });
		const settings = acode.require("settings");
		settings.value.fontSize = "17px";
		Object.assign(settings.value.ai, {
			provider: "custom",
			baseUrls: { custom: data.url },
			models: { custom: "test-model" },
		});
		await settings.update(false);
		localStorage["ai.byok.keys"] = JSON.stringify({ custom: data.key });
		await sleep(4000);
		return 1;`,
		{
			uri: `${URI}/upgrade`,
			draft: DRAFT,
			key: KEY,
			url: `http://10.0.2.2:${PROVIDER_PORT}/v1`,
		},
	);
	return { question };
}

async function find({ connect, js, sh }, provider) {
	await connect();
	await started(js);
	const kept = await js(
		`const find = (name) => editorManager.files.find((it) => it.uri?.endsWith(name) && it.loaded);
		await until(() => find("/draft.txt") && find("/saved.txt"), 30000).catch(() => 0);
		return {
			draft: find("/draft.txt")?.session.doc.toString(),
			saved: find("/saved.txt")?.session.doc.toString(),
			folders: addedFolder.map((it) => it.title),
			fontSize: acode.require("settings").value.fontSize,
			keyInPlainStorage: "ai.byok.keys" in localStorage,
		};`,
	);
	await checkSaved(js);
	const onDisk = sh(`cat ${DIR}/upgrade/draft.txt`);
	provider.play([{ text: "The key works." }]);
	await ask(js, "Hello after the update");
	await says(js, "The key works.");
	const keyWasSent = provider.requests.at(-1).key === `Bearer ${KEY}`;
	const result = { ...kept, onDisk, keyWasSent };
	const isKept =
		kept.draft === `${DRAFT}\non disk\n` &&
		kept.saved === "saved\n" &&
		kept.folders.join() === "upgrade" &&
		kept.fontSize === "17px" &&
		!kept.keyInPlainStorage &&
		onDisk === "on disk" &&
		keyWasSent;
	if (!isKept) throw new Error(JSON.stringify(result));
	return result;
}
