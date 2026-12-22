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
		id: "P2-04",
		title: "Two files of the same name are told apart, and the right one opens",
		async run(kite) {
			const { sh, js, dir } = kite;
			sh(`mkdir -p ${dir}/shop/one ${dir}/shop/two`);
			for (const folder of ["one", "two"])
				sh(`echo '// in ${folder}' > ${dir}/shop/${folder}/file-24.js`);
			await kite.sleep(1500);
			// The index of names is made when the folder is opened.
			await js(
				"const { url } = addedFolder[0]; addedFolder[0].remove(); await acode.require('openfolder')(url, { name: 'shop' }); await sleep(3000); return 1",
			);
			const rows = await find(js, "file-24");
			const shot = kite.shot("same-names");
			const opened = await js(
				`const row = $$("#palette li").find((it) => it.innerText.includes("two"));
				row?.click();
				await sleep(1500);
				return editorManager.activeFile.uri;`,
			);
			await closeAll(js);
			if (rows.length !== 2 || !opened?.endsWith("/two/file-24.js"))
				throw new Error(JSON.stringify({ rows, opened }));
			return { rows, opened, shot };
		},
	},
];
