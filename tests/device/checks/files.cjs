// Explorer and editor on real shared storage, with changes from outside.
const { closeAll, dismiss, find } = require("../app.cjs");
const TEXT = "editorManager.activeFile.session.doc.toString()";
const PAGE =
	'<!DOCTYPE html><html><head><meta charset="utf-8"><title>Shop</title><script src="src/app.js"></script></head><body><h1>Shop · café ✓</h1></body></html>';

module.exports = [
	{
		id: "FILES-1",
		title: "Opens a folder and a file in it",
		async run(kite) {
			const { sh, js, dir, uri } = kite;
			sh(`mkdir -p ${dir}/shop/src ${dir}/blog`);
			sh(`echo '${PAGE}' > ${dir}/shop/index.html`);
			sh(
				`printf 'const price = 5;\\nconsole.log(price);\\nmissing.call();\\n' > ${dir}/shop/src/app.js`,
			);
			sh(
				`echo '<!DOCTYPE html><title>Blog</title><h1>Blog</h1>' > ${dir}/blog/index.html`,
			);
			const asked = await dismiss(js);
			await js(
				`await acode.require("openfolder")(data + "/shop", { name: "shop" }); await acode.require("openFile")(data + "/shop/src/app.js", { render: true }); await sleep(1500); return 1`,
				uri,
			);
			const open = await js(
				"({ file: editorManager.activeFile.uri, text: editorManager.activeFile.session.doc.toString().slice(0, 16), folders: addedFolder.map((f) => f.title || f.url) })",
			);
			if (
				!open.file.endsWith("/shop/src/app.js") ||
				open.text !== "const price = 5;"
			)
				throw new Error(JSON.stringify(open));
			await js("acode.exec('toggle-sidebar'); await sleep(700); return 1");
			const shown = await js(
				"$$('#sidebar [data-url]').filter((it) => it.offsetParent).map((it) => it.dataset.name)",
			);
			const shot = kite.shot("explorer");
			if (!shown.includes("index.html"))
				throw new Error(`the explorer shows ${shown}`);
			return { firstStartAsked: asked, ...open, shown, shot };
		},
	},
	{
		id: "FILES-2",
		title: "The explorer shows files another program adds and removes",
		async run(kite) {
			const { sh, js, dir } = kite;
			sh(`echo hi > ${dir}/shop/from-outside.txt`);
			const seen =
				"$$('[data-url]').some((e) => e.dataset.url.endsWith('from-outside.txt'))";
			const began = Date.now();
			await js(`return await until(() => ${seen}, 15000)`);
			const appearedAfterMs = Date.now() - began;
			const shot = kite.shot("explorer-new-file");
			sh(`rm ${dir}/shop/from-outside.txt`);
			await js(`return await until(() => !(${seen}), 15000)`);
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			return { appearedAfterMs, removed: true, shot };
		},
	},
	{
		id: "FILES-3",
		title: "An open file follows the disk, unsaved work is kept",
		async run(kite) {
			const { sh, js, dir } = kite;
			sh(
				`printf 'const price = 7;\\nconsole.log(price);\\nmissing.call();\\n' > ${dir}/shop/src/app.js`,
			);
			const began = Date.now();
			await js(
				`return await until(() => ${TEXT}.includes("price = 7"), 15000)`,
			);
			const shownAfterMs = Date.now() - began;
			await js(
				"const v = editorManager.editor; v.dispatch({ changes: { from: 0, insert: '// mine\\n' } }); return 1",
			);
			sh(`printf 'const price = 9;\\n' > ${dir}/shop/src/app.js`);
			await kite.sleep(7000);
			const mine = await js(TEXT);
			const shot = kite.shot("changed-on-disk");
			if (!mine.startsWith("// mine\nconst price = 7;"))
				throw new Error(`unsaved work was replaced: ${mine}`);
			const warning = await js(
				"$$('.prompt:not(.hide)').at(-1)?.innerText || ''",
			);
			await js(
				"$$('.prompt:not(.hide) button').at(-1)?.click(); await sleep(600); return 1",
			);
			return { shownAfterMs, unsavedKept: true, warning, shot };
		},
	},
	{
		id: "FILES-4",
		title: "Asks before overwriting a newer file, then saves the exact bytes",
		async run(kite) {
			const { sh, js, dir } = kite;
			const text = 'const name = "café ✓";\nconst price = 7;\n';
			await js(
				`const v = editorManager.editor;
				v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: data } });
				window.__saved = null;
				editorManager.activeFile.save().then(() => { window.__saved = "saved"; }, (e) => { window.__saved = String(e); });
				return 1;`,
				text,
			);
			const question = await js(
				"return await until(() => $$('.prompt:not(.hide)').at(-1)?.innerText, 10000)",
			);
			const shot = kite.shot("overwrite-question");
			const untouched = sh(`cat ${dir}/shop/src/app.js`);
			await js("$$('.prompt:not(.hide) button').at(-1).click(); return 1");
			await js("return await until(() => window.__saved, 15000)");
			await kite.sleep(1000);
			const saved = sh(`od -An -tx1 ${dir}/shop/src/app.js | tr -d ' \\n'`);
			if (saved !== Buffer.from(text).toString("hex"))
				throw new Error(`saved ${Buffer.from(saved, "hex")}`);
			if (untouched !== "const price = 9;")
				throw new Error(`written before the answer: ${untouched}`);
			return { question, bytes: saved.length / 2, exact: true, shot };
		},
	},
	{
		id: "FILES-5",
		title: "The file browser opens the phone's storage with one tap",
		async run(kite) {
			const { js } = kite;
			await closeAll(js);
			await js(
				"acode.exec('open', 'file_browser'); await sleep(2500); return 1",
			);
			const rows = "$$('wc-page li.tile').map((it) => it.dataset.name)";
			const storages = await js(rows);
			const shot = kite.shot("storages");
			await js(
				"$('wc-page li.tile[data-uuid=internal-storage]').click(); await sleep(2500); return 1",
			);
			const inside = await js(rows);
			const second = kite.shot("phone-storage");
			await js("localStorage.removeItem('fileBrowserState'); return 1");
			await closeAll(js);
			await closeAll(js);
			if (!inside.includes("Kite-check"))
				throw new Error(JSON.stringify({ storages, inside }));
			return { storages, inside: inside.length, shots: [shot, second] };
		},
	},
	{
		id: "FILES-6",
		title: "A folder is packed as a zip, and a zip is imported as a project",
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			await closeAll(js);
			await js(
				`acode.exec("open", "file_browser"); await sleep(1500);
				const menu = async (button, action) => {
					$$("wc-page").at(-1).querySelector("header ." + button).click();
					(await until(() => $$("li[action='" + action + "']").find((it) => it.offsetParent), 5000)).click();
					await sleep(700);
				};
				const tile = (name) => until(() => $$("wc-page li.tile").find((it) => it.dataset.name === name), 15000);
				$("wc-page li.tile[data-uuid=internal-storage]").click();
				(await tile("Kite-check")).click();
				await tile("blog");
				await menu("more_vert", "select-items");
				(await tile("blog")).click();
				await sleep(500);
				await menu("more_vert", "compress");
				await tile("blog.zip");
				const pick = sdcard.openDocumentFile;
				sdcard.openDocumentFile = (done) => done({ uri: data + "/blog.zip", filename: "blog.zip" });
				for (const name of ["blog 2", "blog 3", "blog 4", "blog 5"]) {
					await menu("add", "import-project-zip");
					await tile(name);
				}
				sdcard.openDocumentFile = pick;
				return 1;`,
				uri,
			);
			await kite.sleep(1500);
			const shot = kite.shot("zipped");
			const same = sh(
				`for n in 2 3 4 5; do diff -r ${dir}/blog "${dir}/blog $n" || exit; done; echo same; ls -l ${dir}/blog.zip`,
			);
			await js("localStorage.fileBrowserState = '[]'; return 1");
			await closeAll(js);
			await closeAll(js);
			if (!same.startsWith("same")) throw new Error(same);
			return { same, shot };
		},
	},
	{
		id: "P2-04",
		title: "Two files of the same name are told apart, and the right one opens",
		async run(kite) {
			const { sh, js, dir } = kite;
			sh(`mkdir -p ${dir}/shop/one ${dir}/shop/two`);
			for (const folder of ["one", "two"])
				sh(`echo '// in ${folder}' > ${dir}/shop/${folder}/file-24.js`);
			await kite.sleep(1500);
			// Kite did not make them, and their folders were never opened in it.
			await kite.sleep(5000);
			await find(js, "file-24");
			await kite.sleep(2500);
			const rows = await js("$$('#hints li').map((it) => it.innerText)");
			const shot = kite.shot("same-names");
			// By finger: a click from a script reached rows that no tap could.
			await kite.tap("#hints li", "two");
			await kite.sleep(1500);
			const opened = await js("editorManager.activeFile.uri");
			await closeAll(js);
			if (rows.length !== 2 || !opened?.endsWith("/two/file-24.js"))
				throw new Error(JSON.stringify({ rows, opened }));
			return { rows, opened, shot };
		},
	},
];
