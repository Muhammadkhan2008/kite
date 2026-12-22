// What goes wrong on real phones: no internet and no space. Runs last.
const { dismiss, started: ready } = require("../app.cjs");
const START = "am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity";
const FILL = "/data/local/tmp/kite-fill";
const COPY = `const copy = (from, folder) => new Promise((done, failed) =>
	system.copyToUri(from, folder, "aterm_backup.tar", done, failed));`;
const RESTORE = `${COPY}
	await copy(data, Bridge.file.dataDirectory);
	return Terminal.restore().then(() => "ok", (error) => String(error?.message || error));`;

module.exports = [
	{
		id: "NET-1",
		title: "Without internet Kite starts, edits, saves and says what is wrong",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, uri, APP } = kite;
			sh("svc wifi disable; svc data disable");
			try {
				sh(`am force-stop ${APP}`);
				await kite.sleep(1500);
				sh(START);
				await kite.connect();
				const started = await js(
					"const began = performance.now(); await until(() => window.acode && $('#root header'), 60000); return { waitedMs: Math.round(performance.now() - began), online: navigator.onLine }",
				);
				await ready(js);
				const asked = await dismiss(js);
				await js(
					`await acode.require("openFile")(data, { render: true });
					await until(() => editorManager.activeFile.uri === data && editorManager.activeFile.loaded, 20000);
					editorManager.editor.dispatch({ changes: { from: 0, insert: "// offline\\n" } });
					await acode.exec("save", false);
					await until(() => !editorManager.activeFile.isUnsaved, 20000);
					return 1;`,
					`${uri}/shop/src/app.js`,
				);
				const saved = sh(`head -1 ${dir}/shop/src/app.js`);
				const cloud = await js(
					`acode.exec("open", "ai-cloud"); await sleep(9000);
					return document.body.innerText.match(/[^\\n]*(internet|offline|reach|connect)[^\\n]*/i)?.[0] || "";`,
				);
				const shot = kite.shot("offline");
				if (saved !== "// offline") throw new Error(`on disk: ${saved}`);
				return { ...started, asked, saved, cloudSays: cloud, shot };
			} finally {
				sh("svc wifi enable; svc data enable");
			}
		},
	},
	{
		id: "TERM-3",
		title: "A saved Linux comes back; a damaged backup changes nothing",
		seconds: 240,
		async run(kite) {
			const { js, sh, asApp, dir } = kite;
			const saved = await js(
				`${COPY}
				const began = Date.now();
				await copy(await Terminal.backup(), data);
				return { ms: Date.now() - began };`,
				`file:///storage/emulated/0/Kite-check`,
				200,
			);
			const archive = `${dir}/aterm_backup.tar`;
			saved.bytes = Number(sh(`stat -c %s ${archive}`));
			asApp("echo later > files/alpine/etc/added-later");
			sh(`head -c ${Math.round(saved.bytes / 2)} ${archive} > ${dir}/half.tar`);
			const refused = await js(RESTORE, `file:///sdcard/Kite-check/half.tar`);
			const kept = asApp("cat files/alpine/etc/added-later");
			const restored = await js(
				RESTORE,
				`file:///sdcard/Kite-check/aterm_backup.tar`,
				200,
			);
			const added = asApp(
				"ls files/alpine/etc/added-later 2>/dev/null || echo gone",
			);
			const works = await js(
				"Executor.BackgroundExecutor.execute('. /etc/os-release; echo $ID; ls /public | head -1', true)",
			);
			sh(`rm ${archive} ${dir}/half.tar`);
			const seen = { saved, refused, kept, restored, added, works };
			if (
				!/Nothing was changed/.test(refused) ||
				kept !== "later" ||
				restored !== "ok" ||
				added !== "gone" ||
				!/alpine/.test(works)
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "PERM-1",
		title: "Without storage access Kite says which switch to turn on",
		seconds: 150,
		async run(kite) {
			const { js, sh, uri, APP, facts } = kite;
			if (Number(facts.api) < 33)
				return { skipped: "Android 13 and newer only" };
			const restart = async (mode) => {
				sh(`appops set ${APP} MANAGE_EXTERNAL_STORAGE ${mode}`);
				await kite.sleep(1000);
				sh(`am force-stop ${APP}`);
				await kite.sleep(1500);
				sh(START);
				await kite.connect();
				await ready(js);
			};
			let said;
			let shot;
			try {
				await restart("deny");
				await js(
					"for (const it of [...addedFolder]) it.remove(); await acode.require('openfolder')(data, { name: 'shop' }); return 1",
					`${uri}/shop`,
				);
				said = await js(
					"return await until(() => $$('.prompt:not(.hide)').map((it) => it.innerText).find((it) => /All files access/.test(it)), 20000)",
				);
				shot = kite.shot("no-storage-access");
			} finally {
				await restart("allow");
			}
			await dismiss(js);
			const entries = await js(
				"(await acode.require('fs')(data).lsDir()).map((it) => it.name)",
				`${uri}/shop`,
			);
			if (!entries.includes("index.html"))
				throw new Error(`after allowing: ${entries}`);
			return { said, afterAllowing: entries.length, shot };
		},
	},
	{
		id: "DISK-1",
		title: "A save on a full phone fails loudly and keeps the old file",
		seconds: 240,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			const file = `${dir}/shop/precious.txt`;
			sh(`seq 1 5000 > ${file}`);
			const sum = () => sh(`md5sum ${file}`).split(" ")[0];
			const before = sum();
			await js(
				`await acode.require("openFile")(data, { render: true });
				await until(() => editorManager.activeFile.uri === data && editorManager.activeFile.loaded, 20000);
				editorManager.editor.dispatch({ changes: { from: 0, insert: "0123456789abcde\\n".repeat(2000000) } });
				return 1;`,
				`${uri}/shop/precious.txt`,
			);
			let answer;
			try {
				fill(sh);
				answer = await js(
					`const saving = acode.exec("save");
					const box = await until(() => $$(".prompt:not(.hide)").find((it) => /space/i.test(it.innerText)), 100000).catch(() => null);
					return { said: box?.innerText.replace(/\\n+/g, " | ") || "nothing", stillUnsaved: editorManager.activeFile.isUnsaved, textLength: editorManager.editor.state.doc.length };`,
					null,
					110,
				);
				answer.shot = kite.shot("phone-full");
				answer.free = sh("df -k /data | tail -1");
				answer.sameFile = sum() === before;
			} finally {
				sh(`rm -f ${FILL}*`);
			}
			await js(
				`$$(".prompt:not(.hide) button").at(-1)?.click(); await sleep(800);
				await acode.exec("save", false);
				await until(() => !editorManager.activeFile.isUnsaved, 60000);
				return 1;`,
				null,
				110,
			);
			answer.savedAfterwards = Number(sh(`stat -c %s ${file}`));
			const good =
				answer.sameFile &&
				answer.stillUnsaved &&
				/space/i.test(answer.said) &&
				answer.savedAfterwards === answer.textLength;
			if (!good) throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
];

/** Leaves no room on the phone's storage. */
function fill(sh) {
	const options = { timeout: 150000 };
	sh(
		`fallocate -l $(( $(df -k /data | tail -1 | awk '{print $4}') - 2048 ))k ${FILL}1 || true`,
		options,
	);
	for (const n of [2, 3])
		sh(
			`dd if=/dev/zero of=${FILL}${n} bs=64k 2>/dev/null || true; sync; sleep 2`,
			options,
		);
}
