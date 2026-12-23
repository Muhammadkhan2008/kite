// A day of work: editing, a large file, rotation and Git, on the real phone.
const { closeAll, dismiss, openFolder } = require("../app.cjs");
const { type, content } = require("../shell.cjs");
const OPEN =
	"await acode.require('openFile')(data, { render: true }); await until(() => editorManager.activeFile.uri === data && editorManager.activeFile.loaded, 30000);";
const TEXT = "editorManager.editor.state.doc.toString()";
const SAVED =
	"await acode.exec('save', false); await until(() => !editorManager.activeFile.isUnsaved, 20000);";

module.exports = [
	{
		id: "EDIT-1",
		title: "Edit, undo, redo, replace everywhere and save",
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(`printf 'one = 1\\ntwo = one\\n' > ${dir}/shop/edit.py`);
			const steps = await js(
				`${OPEN}
				const steps = {};
				const press = (key) => view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key, code: "Key" + key.toUpperCase(), keyCode: key.toUpperCase().charCodeAt(0), ctrlKey: true, bubbles: true, cancelable: true }));
				const view = editorManager.editor;
				view.dispatch({ changes: { from: 0, insert: "# é ✓ اردو\\n" }, userEvent: "input.type" });
				steps.edited = ${TEXT};
				press("z"); await sleep(200);
				steps.undone = ${TEXT};
				press("y"); await sleep(200);
				steps.redone = ${TEXT};
				acode.exec("replace");
				const find = await until(() => $("#search_row1 input")?.offsetParent && $("#search_row1 input"), 10000);
				const replace = $("#search_row2 input");
				find.value = "one"; find.dispatchEvent(new Event("input", { bubbles: true }));
				replace.value = "first"; replace.dispatchEvent(new Event("input", { bubbles: true }));
				await sleep(500);
				return steps;`,
				`${uri}/shop/edit.py`,
			);
			// Nothing may stand in the way of typing in a file just opened.
			steps.question = await dismiss(js);
			await kite.tap("#search_row2 [data-id=search-replace-all]");
			steps.replaced = await js(
				`await sleep(600); const text = ${TEXT}; ${SAVED} return text;`,
			);
			const shot = kite.shot("replace");
			await closeAll(js);
			const onDisk = `${sh(`cat ${dir}/shop/edit.py`)}\n`;
			const want = "# é ✓ اردو\nfirst = 1\ntwo = first\n";
			if (
				steps.undone !== "one = 1\ntwo = one\n" ||
				steps.redone !== steps.edited ||
				steps.question ||
				onDisk !== want
			)
				throw new Error(JSON.stringify({ steps, onDisk }));
			return { steps, onDisk, shot };
		},
	},
	{
		id: "BIG-1",
		title: "A file of 50,000 lines opens, scrolls, changes and saves",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, uri } = kite;
			sh(
				`seq 1 50000 | sed 's/.*/const item& = { id: &, name: "item &" };/' > ${dir}/shop/big.js`,
			);
			const before = Number(sh(`stat -c %s ${dir}/shop/big.js`));
			const times = await js(
				`const began = performance.now();
				${OPEN}
				const openedMs = Math.round(performance.now() - began);
				const view = editorManager.editor;
				const end = view.state.doc.length;
				const typing = performance.now();
				view.dispatch({ selection: { anchor: end }, scrollIntoView: true, changes: { from: end, insert: "// the end\\n" } });
				await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
				const editMs = Math.round(performance.now() - typing);
				await sleep(500);
				view.scrollDOM.dispatchEvent(new Event("touchstart", { bubbles: true }));
				view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight;
				await sleep(1200);
				const last = view.contentDOM.innerText.trim().split("\\n").slice(-3);
				const shown = last.join().includes("item50000");
				const saving = performance.now();
				${SAVED}
				return { lines: view.state.doc.lines, openedMs, editMs, shown, last, savedMs: Math.round(performance.now() - saving) };`,
				`${uri}/shop/big.js`,
			);
			const after = Number(sh(`stat -c %s ${dir}/shop/big.js`));
			const shot = kite.shot("big-file");
			if (!times.shown || after !== before + 11)
				throw new Error(JSON.stringify({ times, before, after }));
			return { ...times, before, after, shot };
		},
	},
	{
		id: "SCROLL-1",
		title: "A swipe right after opening a file is not undone",
		async run({ js }) {
			const rows = await js(
				`const Tab = acode.require("editorFile");
				const text = Array.from({ length: 5000 }, (it, i) => "const item" + i + " = 1;").join("\\n");
				const long = new Tab("long.js", { text, render: true });
				await sleep(800);
				const other = new Tab("other.js", { text: "1", render: true });
				const rows = [];
				for (const wait of [0, 60, 100]) {
					other.makeActive();
					await sleep(900);
					long.makeActive();
					await sleep(wait);
					const view = editorManager.editor;
					const box = view.scrollDOM;
					// The rows of a new tab are measured later, which moves the scroll position
					// so that the same line stays at the top. So measure first, then read.
					const top = () => view.lineBlockAtHeight(0) && view.state.doc.lineAt(view.lineBlockAtHeight(box.scrollTop - view.documentPadding.top).from).number;
					box.dispatchEvent(new Event("touchstart", { bubbles: true }));
					box.scrollTop += 5000;
					const put = top();
					await sleep(900);
					rows.push({ wait, put, stays: top() });
					box.scrollTop = 0;
					await sleep(600);
				}
				await long.remove(true);
				await other.remove(true);
				return rows;`,
			);
			if (rows.some(({ put, stays }) => put < 50 || Math.abs(put - stays) > 1))
				throw new Error(JSON.stringify(rows));
			return rows;
		},
	},
	{
		id: "ROT-1",
		title: "Turning the phone keeps the text and nothing leaves the screen",
		async run(kite) {
			const { js, sh, uri } = kite;
			await js(
				`${OPEN} editorManager.editor.dispatch({ changes: { from: 0, insert: "# not saved\\n" } }); return 1`,
				`${uri}/shop/edit.py`,
			);
			const look = `({ width: innerWidth, height: innerHeight, page: document.documentElement.scrollWidth, header: $("#root header").getBoundingClientRect().width, unsaved: editorManager.activeFile.isUnsaved, first: ${TEXT}.split("\\n")[0], out: $$("#root header .icon").filter((it) => it.offsetParent && it.getBoundingClientRect().right > innerWidth + 1).length })`;
			sh("settings put system accelerometer_rotation 0");
			const looks = {};
			const shots = [];
			for (const [name, turn] of [
				["landscape", 1],
				["portrait", 0],
			]) {
				sh(`settings put system user_rotation ${turn}`);
				await kite.sleep(3500);
				looks[name] = await js(look);
				shots.push(kite.shot(name));
			}
			await js(
				"editorManager.editor.dispatch({ changes: { from: 0, to: 12 } }); await acode.exec('save', false); return 1",
			);
			const { landscape, portrait } = looks;
			const bad = Object.values(looks).some(
				(it) =>
					it.page > it.width + 1 ||
					it.out ||
					!it.unsaved ||
					it.first !== "# not saved",
			);
			if (
				bad ||
				landscape.width <= landscape.height ||
				portrait.width >= portrait.height
			)
				throw new Error(JSON.stringify(looks));
			return { ...looks, shots };
		},
	},
	{
		id: "PROJ-1",
		title: "A closed project is asked about, and never swapped silently",
		async run(kite) {
			const { js } = kite;
			await openFolder(kite, "blog");
			await js(
				`localStorage.setItem("kite.project", data);
				acode.exec("toggle-sidebar"); await sleep(700);
				$('.app-icons-container [title="Source control"]').click(); return 1`,
				`${kite.uri}/closed-one`,
			);
			const said = await js(
				"return await until(() => $('.sc-notice')?.innerText.replace(/\\n+/g, ' | '), 20000)",
			);
			const shot = kite.shot("project-closed");
			await kite.tap(".sc-notice .sc-primary", "Choose project");
			await js(
				`const item = await until(() => $$(".prompt li, .prompt .tile").find((it) => it.innerText.trim().startsWith("blog")), 8000);
				item.click(); await sleep(1500); return 1`,
			);
			const project = await js("localStorage.getItem('kite.project')");
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			if (!/"closed-one" is closed/.test(said) || !project.endsWith("/blog"))
				throw new Error(JSON.stringify({ said, project }));
			return { said, project, shot };
		},
	},
	{
		id: "GIT-1",
		title: "Source control shows, stages and commits a change",
		seconds: 240,
		async run(kite) {
			const { js, sh, dir } = kite;
			await openFolder(kite, "blog");
			await js(
				"if ($('.kite-terminal-panel')?.hidden !== false) acode.exec('toggle-terminal-panel'); await sleep(1500); return 1",
			);
			await type(
				kite,
				`(command -v git || apk add git; cd ${dir}/blog && git init -b main; git config user.name Sam; git config user.email sam@example.com; git add -A; git commit -m First; git log --oneline; echo end) > ${dir}/git.txt 2>&1`,
			);
			const setup = await content(kite, `${dir}/git.txt`, 180000);
			sh(`echo '<p>New</p>' >> ${dir}/blog/index.html`);
			const seen = await js(
				`acode.exec("toggle-terminal-panel"); await sleep(500);
				acode.exec("toggle-sidebar"); await sleep(700);
				$('.app-icons-container [title="Source control"]').click();
				await until(() => $(".sc-file .sc-open"), 40000);
				return $$(".sc-file .sc-open").map((it) => it.title);`,
			);
			const shots = [kite.shot("git-changes")];
			const committed = await js(
				`$('.source-control [title="Stage: all"]').click();
				await until(() => $$(".sc-group-head").some((it) => /staged/i.test(it.innerText) && !/un/i.test(it.innerText)), 30000);
				const box = $(".sc-message");
				box.value = "Add a line"; box.dispatchEvent(new Event("input", { bubbles: true }));
				await sleep(300);
				$(".sc-primary").click();
				return await until(() => !$(".sc-file"), 40000).then(() => true, () => false);`,
			);
			if (!committed) throw new Error(`no commit: ${setup.join(" | ")}`);
			shots.push(kite.shot("git-committed"));
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			sh(`rm ${dir}/git.txt`);
			await js(
				"acode.exec('toggle-terminal-panel'); await sleep(1200); return 1",
			);
			await type(
				kite,
				`(cd ${dir}/blog; git log --format=%s; git status --short; echo end) > ${dir}/git.txt 2>&1`,
			);
			const log = await content(kite, `${dir}/git.txt`);
			await openFolder(kite, "shop");
			if (log[0] !== "Add a line" || log[1] !== "First" || log.length !== 2)
				throw new Error(JSON.stringify({ setup, seen, log }));
			return { seen, log, shots };
		},
	},
	{
		id: "LINK-1",
		title: "Deleting node_modules leaves the code its links point to",
		async run(kite) {
			const { js } = kite;
			await closeAll(js);
			const inLinux = (command) =>
				js(
					`return Executor.BackgroundExecutor.execute("sh -c '" + data + "'", true)`,
					command,
				);
			await inLinux(
				"mkdir -p /home/linked/copies /home/linked/app/node_modules /home/linked/app/packages/ui; cd /home/linked/app; echo my own code > packages/ui/index.js; ln -s ../packages/ui node_modules/ui; ln -s . itself; ln -s /usr/bin/nothing-here python3; echo echo it runs > run.sh; chmod +x run.sh",
			);
			await js(
				`const home = "file:///data/user/0/com.kite.editor/files/public/linked";
				await acode.require("fs")(home + "/app").copyTo(home + "/copies");
				for (const it of [...addedFolder]) it.remove?.();
				await acode.require("openfolder")(home + "/app", { name: "app" });
				await sleep(1500);
				acode.require("sidebarApps").open("files");
				await sleep(500);
				const row = (find) => until(() => $$("li, #sidebar [data-url]").find((it) => it.offsetParent && find(it)), 10000);
				(await row((it) => it.dataset.name === "node_modules")).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
				(await row((it) => /^delete$/i.test(it.innerText.trim()))).click();
				await sleep(900);
				$$(".prompt button").find((it) => /^ok$/i.test(it.innerText.trim())).click();
				await sleep(2500);
				return 1;`,
			);
			const shot = kite.shot("links-kept");
			const left = await inLinux(
				"cd /home/linked/app; ls; cat packages/ui/index.js; cd ../copies/app; readlink itself; readlink node_modules/ui; readlink python3; cat node_modules/ui/index.js; ./run.sh",
			);
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			await openFolder(kite, "shop");
			const wanted =
				"itself packages python3 run.sh my own code . ../packages/ui /usr/bin/nothing-here my own code it runs";
			if (left.trim().replace(/\s+/g, " ") !== wanted) throw new Error(left);
			return { left: left.trim().split("\n"), shot };
		},
	},
];
