// Explorer and editor on real shared storage, with changes from outside.
module.exports = [
	{
		id: "FILES-1",
		title: "Opens a folder and a file in it",
		async run(kite) {
			const { sh, js, dir, uri } = kite;
			sh(`mkdir -p ${dir}/shop/src ${dir}/blog`);
			sh(
				`echo '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Shop</title><script src="src/app.js"></script></head><body><h1>Shop · café ✓</h1></body></html>' > ${dir}/shop/index.html`,
			);
			sh(
				`printf 'const price = 5;\\nconsole.log(price);\\nmissing.call();\\n' > ${dir}/shop/src/app.js`,
			);
			sh(
				`echo '<!DOCTYPE html><title>Blog</title><h1>Blog</h1>' > ${dir}/blog/index.html`,
			);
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
			return { ...open, shot: kite.shot("explorer") };
		},
	},
	{
		id: "FILES-2",
		title: "The explorer shows files another program adds and removes",
		async run(kite) {
			const { sh, js, dir } = kite;
			sh(`echo hi > ${dir}/shop/from-outside.txt`);
			const find =
				"$$('[data-url]').some((e) => e.dataset.url.endsWith('from-outside.txt'))";
			const began = Date.now();
			await js(`return await until(() => ${find}, 15000)`);
			const seen = Date.now() - began;
			const shot = kite.shot("explorer-new-file");
			sh(`rm ${dir}/shop/from-outside.txt`);
			await js(`return await until(() => !(${find}), 15000)`);
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			return { appearedAfterMs: seen, removed: true, shot };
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
			const text = "editorManager.activeFile.session.doc.toString()";
			await js(
				`return await until(() => ${text}.includes("price = 7"), 15000)`,
			);
			await js(
				"const v = editorManager.editor; v.dispatch({ changes: { from: 0, insert: '// mine\\n' } }); return 1",
			);
			sh(`printf 'const price = 9;\\n' > ${dir}/shop/src/app.js`);
			await kite.sleep(5000);
			const mine = await js(text);
			const shot = kite.shot("changed-on-disk");
			if (!mine.startsWith("// mine\nconst price = 7;"))
				throw new Error(`unsaved work was replaced: ${mine}`);
			return {
				unsavedKept: true,
				dialog: await js("$('.prompt, .alert, #toast')?.innerText || ''"),
				shot,
			};
		},
	},
	{
		id: "FILES-4",
		title: "Saves the exact bytes",
		async run({ sh, js, dir }) {
			await js(
				"$$('.prompt button, .alert button').at(-1)?.click(); await sleep(500); const v = editorManager.editor; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: 'const name = \"café ✓\";\\nconst price = 7;\\n' } }); await editorManager.activeFile.save(); await sleep(1200); return 1",
			);
			await js(
				"$$('.prompt button, .alert button').at(-1)?.click(); await sleep(1000); return 1",
			);
			const saved = sh(`od -An -tx1 ${dir}/shop/src/app.js | tr -d ' \\n'`);
			const wanted = Buffer.from(
				'const name = "café ✓";\nconst price = 7;\n',
			).toString("hex");
			if (saved !== wanted)
				throw new Error(`saved ${Buffer.from(saved, "hex")}`);
			return { bytes: saved.length / 2, exact: true };
		},
	},
];
