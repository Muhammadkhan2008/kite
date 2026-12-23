// Extensions from the store that ships with the app (Review 6: P2-03, G4).
const { closeAll, dismiss } = require("../app.cjs");
const MATCHA = "rgb(26, 32, 27)";
const STATS = "acode.execCommand('kite-file-stats')";

module.exports = [
	{
		id: "P2-03a",
		title: "Matcha is found, installed and used as the editor's theme",
		seconds: 120,
		async run(kite) {
			const { js } = kite;
			await openStore(js);
			const found = await install(js, "Matcha");
			const shot = kite.shot("store-matcha");
			await closeAll(js);
			await js(
				`acode.exec("open", "settings");
				const press = async (selector, name) => {
					const item = await until(() => $$(selector).find((it) => it.offsetParent && it.innerText.trim().startsWith(name)), 10000);
					item.scrollIntoView({ block: "center" });
					item.click();
					await sleep(1000);
				};
				await press(".list-item", "Theme");
				await press("#theme-setting .options span", "Editor");
				await press("#theme-list .list-item", "Matcha");
				return 1;`,
			);
			const chosen = kite.shot("theme-page");
			await closeAll(js);
			const background = await editorColor(js);
			if (background !== MATCHA) throw new Error(`background ${background}`);
			const shots = [shot, chosen, kite.shot("matcha")];
			return { found, background, shots };
		},
	},
	{
		id: "P2-03b",
		title: "File Stats counts 10,000 lines right and can be turned off",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(`seq 1 10000 > ${dir}/shop/ten-thousand.txt`);
			await openStore(js);
			const found = await install(js, "File Stats");
			await closeAll(js);
			await js(
				"await acode.require('openFile')(data + '/shop/ten-thousand.txt', { render: true }); await sleep(2500); return 1",
				uri,
			);
			await js(`${STATS}; await sleep(1200); return 1`);
			const said = await js(
				"$$('.prompt:not(.hide)').at(-1)?.innerText.replace(/\\s+/g, ' ')",
			);
			const shot = kite.shot("file-stats");
			await closeAll(js);
			await openStore(js);
			await js(
				`const item = await until(() => $$(".ext-item").find((it) => it.innerText.startsWith("File Stats")), 10000);
				item.querySelector(".ext-more").click();
				const off = await until(() => $$(".prompt li, .prompt .tile").find((it) => it.innerText.trim() === "Turn off"), 8000);
				off.click();
				await sleep(1500);
				return 1;`,
			);
			const offShot = kite.shot("file-stats-off");
			const gone = await js(
				`try { return ${STATS} ? "still runs" : "gone"; } catch (e) { return "gone"; }`,
			);
			await closeAll(js);
			if (!/Lines 10,?000\b/.test(said || "") || gone !== "gone")
				throw new Error(JSON.stringify({ said, gone }));
			return { found, said, afterTurningOff: gone, shots: [shot, offShot] };
		},
	},
];
Object.assign(module.exports, { editorColor, openStore, install });

function editorColor(js) {
	return js("getComputedStyle($('.cm-editor')).backgroundColor");
}

async function openStore(js) {
	await dismiss(js);
	await js(
		`acode.require("sidebarApps").open?.("extensions");
		if (!$(".ext-header")?.offsetParent) acode.exec("toggle-sidebar");
		await until(() => $(".ext-header")?.offsetParent, 10000);
		await sleep(1200);
		return 1;`,
	);
}

/** Searches the store and presses Install, like a user. */
async function install(js, name) {
	return js(
		`const search = $(".ext-header input");
		search.value = data;
		search.dispatchEvent(new Event("input", { bubbles: true }));
		const item = await until(() => $$(".ext-item").find((it) => it.innerText.includes(data) && it.querySelector(".ext-action")), 15000);
		const text = item.innerText.replace(/\\n+/g, " | ");
		const began = performance.now();
		const at = (time) => ((time - began) / 1000).toFixed(1);
		const steps = [];
		const watch = setInterval(() => {
			const says = $("#__loader")?.innerText.replace(/\\s+/g, " ") || "no dialog";
			if (!steps.at(-1)?.endsWith(says)) steps.push(at(performance.now()) + " " + says);
		}, 100);
		item.querySelector(".ext-action").click();
		const done = await until(() => $$(".ext-item").find((it) => it.innerText.includes(data) && it.querySelector(".ext-more")), 90000).then(() => true, () => false);
		clearInterval(watch);
		const loaded = performance.getEntriesByType("resource")
			.filter((it) => it.startTime > began)
			.map((it) => at(it.startTime) + "-" + at(it.responseEnd) + " " + it.name.split("/").slice(-2).join("/"));
		const took = { seconds: at(performance.now()), steps, loaded: loaded.slice(0, 30) };
		if (!done) throw new Error(JSON.stringify(took));
		await sleep(800);
		return { text, ...took };`,
		name,
	);
}
