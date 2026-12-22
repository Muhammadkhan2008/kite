// Renaming, copying and pasting in the file browser, next to files that must
// stay what they are.
const { answer, closeAll, openFolder } = require("../app.cjs");
const TEXT = "editorManager.activeFile.session.doc.toString()";

// `data` is the folder of the test projects.
const TOOLS = `
	const f = acode.require("fs");
	const dir = data + "/names";
	const row = (find) => until(() => $$("li").find((it) => it.offsetParent && find(it)), 8000);
	const tile = (name) => until(() => $$("wc-page li.tile").find((it) => it.dataset.name === name), 15000);
	const menu = async (button, action) => {
		$$("wc-page").at(-1).querySelector("header ." + button).click();
		(await row((it) => it.getAttribute("action") === action)).click();
		await sleep(700);
	};
	const text = async (path) => {
		const file = f(dir + "/" + path);
		return (await file.exists()) ? file.readFile("utf-8") : null;
	};
`;

module.exports = [
	{
		id: "FILES-7",
		title: "Renaming and pasting never touch another file",
		async run(kite) {
			const { js, uri } = kite;
			await closeAll(js);
			await js(
				`${TOOLS}
				const folder = async (at, name) => (await f(at + "/" + name).exists()) || f(at).createDirectory(name);
				const file = async (at, name, content) => {
					const it = f(at + "/" + name);
					if (await it.exists()) await it.writeFile(content);
					else await f(at).createFile(name, content);
				};
				await folder(data, "names");
				await folder(dir, "shop");
				await folder(dir + "/shop", "src");
				await folder(dir, "shop-old");
				await file(dir + "/shop/src", "app.js", "// new");
				await file(dir + "/shop-old", "app.js", "// old");
				await file(dir, "a.txt", "a");
				await file(dir, "b.txt", "b");
				for (const path of ["shop/src/app.js", "shop-old/app.js"])
					await acode.require("openFile")(dir + "/" + path, { render: true });
				acode.exec("open", "file_browser");
				await sleep(1500);
				$("wc-page li.tile[data-uuid=internal-storage]").click();
				(await tile("Kite-check")).click();
				(await tile("names")).click();
				await tile("a.txt");
				return 1;`,
				uri,
			);

			await rename(kite, "shop", "store");
			const files = await js(
				`return editorManager.files.map((it) => it.uri || "").filter((it) => it.includes("/names/")).map((it) => it.split("/names/")[1]);`,
			);
			await rename(kite, "a.txt", "b.txt");
			const said = await js(
				`return $$(".prompt").at(-1)?.innerText.replace(/\\n+/g, " | ") || "";`,
			);
			const shots = [kite.shot("name-taken")];
			await js(
				`$$(".prompt button").find((it) => /^ok$/i.test(it.innerText.trim()))?.click(); await sleep(700); return 1;`,
			);
			const afterRename = await contents(kite);

			await js(
				`${TOOLS}
				await menu("more_vert", "select-items");
				(await tile("shop-old")).click();
				await sleep(500);
				await menu("more_vert", "copy");
				await menu("more_vert", "paste");
				await sleep(2500);
				return 1;`,
				uri,
			);
			shots.push(kite.shot("pasted-again"));
			const twin = await js(`${TOOLS} return text("shop-old 2/app.js");`, uri);
			await js("localStorage.fileBrowserState = '[]'; return 1");
			await closeAll(js);
			await closeAll(js);

			const seen = { files, said, afterRename, twin };
			if (
				files.join() !== "store/src/app.js,shop-old/app.js" ||
				!said.includes("already exists") ||
				afterRename.join() !== "a,b" ||
				twin !== "// old"
			)
				throw new Error(JSON.stringify(seen));
			return { ...seen, shots };
		},
	},
	{
		id: "FILES-8",
		title: "A folder tapped twice opens once; two projects of the same kind",
		async run(kite) {
			const { js, uri } = kite;
			await closeAll(js);
			const way = await js(
				`${TOOLS}
				acode.exec("open", "file_browser");
				await sleep(1500);
				$("wc-page li.tile[data-uuid=internal-storage]").click();
				(await tile("Kite-check")).click();
				const folder = await tile("names");
				folder.click();
				folder.click();
				await tile("a.txt");
				await sleep(800);
				return $$("wc-page .navigation .nav").map((it) => it.dataset.name).slice(-2);`,
				uri,
			);
			for (const wanted of ["html", "html 2"]) {
				await js(
					`${TOOLS}
					$$("wc-page").at(-1).querySelector("header .add").click();
					(await row((it) => it.getAttribute("value") === "project")).click();
					(await until(() => $(".prompt.select li"), 8000)).click();
					await until(() => $(".prompt input")?.value === "${wanted}", 8000);
					$$(".prompt button[type=submit]").at(-1).click();
					await tile("${wanted}");
					await sleep(1000);
					return 1;`,
					uri,
				);
			}
			const shot = kite.shot("second-project");
			const waits = await js(`return Boolean($("#__loader:not(.hide)"));`);
			const page = await js(`${TOOLS} return text("html 2/index.html");`, uri);
			await js("localStorage.fileBrowserState = '[]'; return 1");
			await closeAll(js);
			await closeAll(js);
			if (
				way.join() !== "Kite-check,names" ||
				waits ||
				!page.includes("<title>html 2</title>")
			)
				throw new Error(JSON.stringify({ way, waits, page }));
			return { way, shot };
		},
	},
	{
		id: "FILES-9",
		title:
			"A folder and files with #, % and spaces open, save and follow the disk",
		async run(kite) {
			const { js, sh, dir } = kite;
			await closeAll(js);
			const name = "C# 50% off";
			const file = `'${dir}/${name}/My%20File.js'`;
			sh(`mkdir -p '${dir}/${name}'; echo 'let a = 1;' > ${file}`);
			await openFolder(kite, name);
			await js("acode.exec('toggle-sidebar'); await sleep(700); return 1");
			await js(
				`(await until(() => ${listed("My%20File.js")}, 10000)).click();
				await until(() => editorManager.activeFile.filename === "My%20File.js" && ${TEXT}.includes("a = 1"), 10000);
				editorManager.editor.dispatch({ changes: { from: 0, insert: "// Kite " } });
				await editorManager.activeFile.save();
				await sleep(1000);
				return 1;`,
			);
			const saved = sh(`cat ${file}`);
			sh(`echo 'let a = 2;' > ${file}; echo hi > '${dir}/${name}/new #1.txt'`);
			const began = Date.now();
			await js(
				`return await until(() => ${TEXT}.startsWith("let a = 2;"), 15000)`,
			);
			const textAfterMs = Date.now() - began;
			await js(
				`if (!$("#sidebar")?.offsetParent) acode.exec("toggle-sidebar");
				await until(() => ${listed("new #1.txt")}, 15000);
				return 1;`,
			);
			const listAfterMs = Date.now() - began;
			const shot = kite.shot("unusual-names");
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			await openFolder(kite, "shop");
			if (saved !== "// Kite let a = 1;") throw new Error(`saved: ${saved}`);
			return { saved, textAfterMs, listAfterMs, shot };
		},
	},
];

function listed(name) {
	return `$$("#sidebar [data-url]").find((it) => it.offsetParent && it.dataset.name === "${name}")`;
}

async function rename({ js, uri }, from, to) {
	await js(
		`${TOOLS}
		(await tile(${JSON.stringify(from)})).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
		(await row((it) => /^rename$/i.test(it.innerText.trim()))).click();
		await sleep(700);
		return 1;`,
		uri,
	);
	await answer(js, to);
	await js("await sleep(1500); return 1");
}

function contents({ js, uri }) {
	return js(`${TOOLS} return [await text("a.txt"), await text("b.txt")];`, uri);
}
