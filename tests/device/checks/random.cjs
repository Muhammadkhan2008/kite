// Somebody who taps on everything: no error of the page, no crash, no dead end.
const { closeAll, openFolder, scene, started } = require("../app.cjs");
const TAPS = 260;
const SEED = 20261225;
/** Leaves Kite, or takes away what the next checks need. */
const NOT = "exit|uninstall|reset|sign out|delete|remove|format sd|restore";
const PICK = `const found = $$("button, a, li, [role=button], .tile, .icon, [action], [data-action], .list-item, input, textarea, [title], .cm-line").filter((it) => {
		const box = it.getBoundingClientRect();
		if (box.width < 4 || box.height < 4) return false;
		const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
		return top && (it.contains(top) || top.contains(it));
	});
	const it = found[Math.floor(data * found.length)];
	if (!it) return null;
	const name = (it.title || it.innerText || it.dataset.id || it.className || it.tagName).toString().replace(/\\s+/g, " ").slice(0, 40);
	const box = it.getBoundingClientRect();
	return { name, x: box.x + box.width / 2, y: box.y + box.height / 2 };`;

module.exports = [
	{
		id: "RANDOM-1",
		title: `${TAPS} random taps: no error, no crash, and Kite still works`,
		seconds: 600,
		async run(kite) {
			const { js, sh, APP, dir, uri } = kite;
			sh(
				`mkdir -p ${dir}/random; echo 'let a = 1;' > ${dir}/random/a.js; echo '# Title' > ${dir}/random/b.md`,
			);
			await closeAll(js);
			await openFolder(kite, "random");
			await js(
				`await acode.require("openFile")(data, { render: true }); return 1`,
				`${uri}/random/a.js`,
			);
			const next = randomNumbers(SEED);
			const pid = sh(`pidof ${APP}`);
			const before = kite.pageErrors.length;
			const trail = [];
			let left = 0;
			for (let count = 0; count < TAPS; count++) {
				if (!sh("dumpsys window | grep mCurrentFocus").includes(APP)) {
					left++;
					trail.push("(came back to Kite)");
					sh(`am start -n ${APP}/com.foxdebug.acode.MainActivity`);
					await kite.sleep(1200);
				}
				// Back on the first screen ends the window, as everywhere in Android.
				if (!kite.isConnected()) {
					trail.push("(a new window)");
					await kite.connect();
					await started(js);
				}
				await act(kite, next, trail);
				if (kite.pageErrors.length > before + 20) break;
			}
			const errors = kite.pageErrors
				.slice(before)
				.filter((it) => !/User cancelled/.test(it));
			const seen = { left, samePid: sh(`pidof ${APP}`) === pid };
			seen.shots = [kite.shot("after-random-taps")];
			await closeAll(js);
			seen.works = await js(
				`await acode.require("openFile")(data, { render: true });
				return await until(() => editorManager.activeFile.uri === data && editorManager.activeFile.loaded, 20000) && true;`,
				`${uri}/random/b.md`,
			);
			if (errors.length || !seen.samePid)
				throw new Error(
					JSON.stringify({
						...seen,
						errors: [...new Set(errors)],
						trail: trail.slice(-40),
						scene: await scene(js),
					}),
				);
			return { ...seen, lastTaps: trail.slice(-12) };
		},
	},
];

async function act(kite, next, trail) {
	const dice = next();
	if (dice < 0.1) {
		trail.push("BACK");
		kite.sh("input keyevent 4");
	} else if (dice < 0.15) {
		trail.push("typed");
		kite.sh("input text 'ab%s1'");
	} else {
		const it = await kite.js(PICK, next());
		if (!it || new RegExp(NOT, "i").test(it.name)) return;
		trail.push(it.name);
		await kite.tapAt(it.x, it.y, dice > 0.95 ? 900 : 0);
	}
	await kite.sleep(250);
}

/** The same taps each time, so that a failure can be repeated. */
function randomNumbers(seed) {
	let state = seed;
	return () => {
		state = (state * 48271) % 2147483647;
		return state / 2147483647;
	};
}
