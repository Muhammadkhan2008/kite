// Help from the AI outside its chat: the commit message, and problems of a
// file. The provider answers from a script.
const {
	atRest,
	closeAll,
	openFolder,
	says,
	useProvider,
} = require("../app.cjs");
const { typeText } = require("../shade.cjs");
const { type, content } = require("../shell.cjs");

const BROKEN = "const total = (a, b) =>\n\treturn a + b;\n";
const FIXED = "const total = (a, b) => a + b;\n";
const TERMINAL =
	"acode.exec('toggle-terminal-panel'); await sleep(1200); return 1";

module.exports = [
	{
		id: "COMMIT-1",
		title:
			"The agent reviews the changes; the commit message is written from them",
		seconds: 240,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite);
			sh(`mkdir -p ${dir}/diary && echo one > ${dir}/diary/day.txt`);
			await openFolder(kite, "diary");
			await js(`if ($('.kite-terminal-panel')?.hidden !== false) ${TERMINAL}`);
			await type(
				kite,
				`(command -v git || apk add git; cd ${dir}/diary && git init -b main; git config user.name Sam; git config user.email sam@example.com; git add -A; git commit -m 'docs: first day'; echo end) > ${dir}/diary-setup.txt 2>&1`,
			);
			const setup = await content(kite, `${dir}/diary-setup.txt`, 180000);
			sh(`echo two >> ${dir}/diary/day.txt`);
			sh(`echo TOKEN=not-for-the-model > ${dir}/diary/.env`);
			provider.play([
				{ tool: "get_changes", args: {} },
				{ text: "Nothing wrong in day.txt." },
				{ text: "docs: write about the second day\n\n- one line more" },
			]);
			await js(
				`acode.exec("toggle-terminal-panel"); await sleep(500);
				acode.exec("toggle-sidebar"); await sleep(700);
				$('.app-icons-container [title="Source control"]').click();
				return await until(() => $$(".sc-file .sc-open").length === 2, 40000) && 1`,
			);
			await kite.tap(".sc-commit .sc-link", "Review with agent");
			await says(js, "Nothing wrong in day.txt.");
			const shots = [kite.shot("review-changes")];
			const seen = provider.requests[1].body.messages.at(-1).content;
			await js(
				`$('.app-icons-container [title="Source control"]').click();
				return await until(() => $$(".sc-file .sc-open").length === 2, 40000) && 1`,
			);
			await kite.tap(".sc-write");
			const message = await js(
				`const box = $(".sc-message");
				return await until(() => !box.readOnly && box.value.includes("one line more") && box.value, 30000);`,
			);
			shots.push(kite.shot("commit-message"));
			const question = provider.requests[2].body.messages.at(-1).content;
			await kite.tap(".sc-commit .sc-primary");
			const committed = await js(
				"return await until(() => !$('.sc-file'), 40000).then(() => true, () => false)",
			);
			shots.push(kite.shot("commit-made"));
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			await js(TERMINAL);
			await type(
				kite,
				`(cd ${dir}/diary; git log --format=%s; echo end) > ${dir}/diary-log.txt 2>&1`,
			);
			const titles = await content(kite, `${dir}/diary-log.txt`);
			await js(TERMINAL);
			await openFolder(kite, "shop");
			const facts = { setup, seen, message, committed, titles, shots };
			const isRight =
				seen.includes("+two") &&
				!seen.includes("not-for-the-model") &&
				question.includes("+two") &&
				question.includes("docs: first day") &&
				question.includes(".env") &&
				!question.includes("not-for-the-model") &&
				titles[0] === "docs: write about the second day";
			if (!isRight) throw new Error(JSON.stringify({ ...facts, question }));
			return facts;
		},
	},
	{
		id: "COMMIT-2",
		title:
			"The keyboard stays while the message is written and the files change",
		seconds: 100,
		async run(kite) {
			const { js, sh, dir } = kite;
			await ready(kite);
			await openFolder(kite, "diary");
			sh(`echo three >> ${dir}/diary/day.txt`);
			await js(
				`acode.exec("toggle-sidebar"); await sleep(700);
				$('.app-icons-container [title="Source control"]').click();
				return await until(() => $('.sc-open[aria-label^="day.txt"]'), 40000) && 1`,
			);
			await js("$('.sc-message').value = ''; return 1");
			await kite.tap(".sc-message");
			await kite.sleep(1500);
			typeText(kite, "docs: ");
			const opened = kite.keyboardShown();
			sh(`echo new > ${dir}/diary/later.txt`);
			// What the editor says when it has saved a file.
			await js(
				`editorManager.emit("save-file", editorManager.activeFile);
				return await until(() => $('.sc-open[aria-label^="later.txt"]'), 40000) && 1`,
			);
			await kite.sleep(1000);
			const stayed = kite.keyboardShown();
			typeText(kite, "third day");
			await kite.sleep(800);
			const message = await js("$('.sc-message').value");
			const shots = [kite.shot("message-keyboard")];
			await closeAll(js);
			const facts = { opened, stayed, message, shots };
			if (!opened || !stayed || message !== "docs: third day")
				throw new Error(JSON.stringify(facts));
			return facts;
		},
	},
	{
		id: "MERGE-1",
		title: "A rebase with a conflict is finished with taps",
		seconds: 240,
		async run(kite) {
			const { js, dir } = kite;
			await ready(kite);
			await js(`if ($('.kite-terminal-panel')?.hidden !== false) ${TERMINAL}`);
			const save = (text, title) =>
				`printf '${text}' > price.txt; git add -A; git commit -qm '${title}'`;
			await type(
				kite,
				`(mkdir -p ${dir}/prices; cd ${dir}/prices && git init -qb main; git config user.name Sam; git config user.email sam@example.com; ${save("top\\none\\nend\\n", "start")}; git switch -qc summer; ${save("top\\nsummer\\nend\\n", "summer price")}; git switch -q main; ${save("top\\nmain\\nend\\n", "main price")}; git switch -q summer; git rebase main; echo end) > ${dir}/merge-setup.txt 2>&1`,
			);
			const setup = await content(kite, `${dir}/merge-setup.txt`, 60000);
			await openFolder(kite, "prices");
			await js(
				`acode.exec("toggle-terminal-panel"); await sleep(500);
				acode.exec("toggle-sidebar"); await sleep(700);
				$('.app-icons-container [title="Source control"]').click();
				return await until(() => $('.sc-open[aria-label="price.txt, conflict"]'), 40000) && 1`,
			);
			const shots = [kite.shot("conflict-panel")];
			await kite.tap('.sc-open[aria-label="price.txt, conflict"]');
			await js(
				"return await until(() => $('.cm-conflict-bar'), 20000) && await sleep(900), 1",
			);
			shots.push(kite.shot("conflict-editor"));
			const bar = await js(
				`return $$(".cm-conflict-bar button").map((it) => {
					const { left, right, height } = it.getBoundingClientRect();
					return { text: it.innerText, height, fits: left >= 0 && right <= innerWidth };
				});`,
			);
			await kite.tap(".cm-conflict-bar button", "Incoming");
			const text = await js(
				`await sleep(500);
				const text = editorManager.activeFile.session.doc.toString();
				acode.exec("save"); await until(() => !editorManager.activeFile.isUnsaved, 10000);
				acode.exec("toggle-sidebar"); await sleep(700);
				return text;`,
			);
			await kite.tap('[aria-label="Mark as resolved: price.txt"]');
			await js(
				"return await until(() => $('.sc-commit .sc-primary')?.disabled === false, 30000) && 1",
			);
			shots.push(kite.shot("conflict-resolved"));
			await kite.tap(".sc-commit .sc-primary", "Continue rebase");
			const ended = await js(
				"return await until(() => $('.sc-empty') && !$('.sc-warning'), 40000).then(() => true, () => false)",
			);
			shots.push(kite.shot("rebase-ended"));
			await js("acode.exec('toggle-sidebar'); await sleep(500); return 1");
			await js(TERMINAL);
			await type(
				kite,
				`(cd ${dir}/prices; git log --format=%s; cat price.txt; echo end) > ${dir}/merge-log.txt 2>&1`,
			);
			const log = await content(kite, `${dir}/merge-log.txt`);
			await js(TERMINAL);
			await closeAll(js);
			await openFolder(kite, "shop");
			const facts = { setup, bar, text, ended, log, shots };
			if (
				!ended ||
				text !== "top\nsummer\nend\n" ||
				bar.length !== 3 ||
				bar.some(({ fits }) => !fits) ||
				log.join() !== "summer price,main price,start,top,summer,end"
			)
				throw new Error(JSON.stringify(facts));
			return facts;
		},
	},
	{
		id: "CLONE-1",
		title: "Home clones a repository from GitHub and opens it",
		seconds: 180,
		async run(kite) {
			const { js } = kite;
			await ready(kite);
			// Home is a tab with its own shadow tree.
			const row = await js(
				`acode.exec("welcome");
				const rows = () => $$(".tab-page-container").flatMap((it) => [...(it.shadowRoot?.querySelectorAll(".home-row") || [])]);
				// A Home that was open already is in the page before it is shown.
				const row = await until(() => rows().find((it) => /Clone repository/.test(it.innerText) && it.offsetHeight), 20000);
				row.scrollIntoView({ block: "center" }); await sleep(700);
				const { left, top, width, height } = row.getBoundingClientRect();
				return { x: left + width / 2, y: top + height / 2 };`,
			);
			const home = kite.shot("home-start");
			await kite.tapAt(row.x, row.y);
			const answer = (value) =>
				js(
					`const input = await until(() => $(".prompt:not(.hide) input"), 40000);
					input.value = data; input.dispatchEvent(new Event("input"));
					await sleep(300); return 1`,
					value,
				);
			await answer("not a repository");
			const refused = await js(
				"return $('.prompt:not(.hide) button[type=submit]').disabled",
			);
			await answer("octocat/Hello-World");
			const shots = [home, kite.shot("clone-question")];
			await kite.tap(".prompt:not(.hide) button[type=submit]");
			await js("await sleep(1200); return 1");
			shots.push(kite.shot("clone-working"));
			const project = await js(
				`return await until(() => (window.addedFolder || []).some(({ url }) => url.endsWith("/public/Hello-World")) && localStorage.getItem("kite.project"), 120000);`,
			);
			await js(
				"return await until(() => $$('.sidebar .tile').some((it) => /README/.test(it.innerText)), 20000).then(() => true, () => false)",
			);
			shots.push(kite.shot("clone-opened"));
			await closeAll(js);
			await openFolder(kite, "shop");
			if (!refused || !/Hello-World$/.test(project))
				throw new Error(JSON.stringify({ refused, project, shots }));
			return { refused, project, shots };
		},
	},
	{
		id: "ASK-1",
		title: "An error that is selected in the terminal goes to the agent",
		seconds: 90,
		async run(kite) {
			const { js, provider } = kite;
			await ready(kite);
			await js(`if ($('.kite-terminal-panel')?.hidden !== false) ${TERMINAL}`);
			await type(kite, "clear; echo planted-error");
			const at = await js(
				`await sleep(1500);
				const screen = $$(".kite-terminal-panel .xterm-screen").find((it) => it.offsetParent);
				const { left, top } = screen.getBoundingClientRect();
				return { x: left + 45, y: top + 9 };`,
			);
			await kite.tapAt(at.x, at.y, 900);
			await js(
				"return await until(() => $$('.terminal-context-menu button').some((it) => it.offsetParent), 8000) && 1",
			);
			const shots = [kite.shot("terminal-selection")];
			const wide = await js(
				"const box = $$('.terminal-context-menu').find((it) => it.offsetParent).getBoundingClientRect(); return [Math.round(box.left), Math.round(box.right), innerWidth]",
			);
			provider.play([{ text: "It was only planted." }]);
			await kite.tap(".terminal-context-menu button", "Fix with agent");
			await says(js, "It was only planted.");
			shots.push(kite.shot("terminal-asked"));
			const task = provider.requests[0].body.messages.at(-1).content;
			await closeAll(js);
			await js(TERMINAL);
			if (!/planted/.test(task) || wide[0] < 0 || wide[1] > wide[2])
				throw new Error(JSON.stringify({ task, wide, at }));
			return { task: task.slice(-300), wide, shots };
		},
	},
	{
		id: "FIX-1",
		title:
			"The problems the editor found go to the agent, which fixes and checks the file",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, uri, provider } = kite;
			await ready(kite);
			sh(`cat > ${dir}/shop/broken.js <<'END'\n${BROKEN}END`);
			// The JavaScript server that comes with Kite finds them.
			await js(
				`await acode.require("openFile")(data, { render: true });
				await until(() => editorManager.activeFile.uri === data && $(".problems-button"), 45000);
				acode.exec("open", "problems");
				return await until(() => $("#problems .preview-actions button"), 10000) && 1;`,
				`${uri}/shop/broken.js`,
			);
			const shots = [kite.shot("problems-fix")];
			provider.play([
				{
					tool: "edit_file",
					args: {
						path: "broken.js",
						old_text: BROKEN.trimEnd(),
						new_text: FIXED.trimEnd(),
					},
				},
				{ tool: "get_problems", args: { path: "broken.js" } },
				{ text: "The arrow had a return without braces." },
			]);
			await kite.tap("#problems .preview-actions button");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('without braces'), 60000) && 1",
			);
			await kite.sleep(500);
			shots.push(kite.shot("problems-fixed"));
			const [task, , checked] = provider.requests.map(
				({ body }) => body.messages.at(-1).content,
			);
			const file = sh(`cat ${dir}/shop/broken.js`);
			await closeAll(js);
			if (
				file !== FIXED.trimEnd() ||
				!task.includes("line 2, `return a + b;`: '{' expected.") ||
				!checked.includes("No errors or warnings in broken.js.")
			)
				throw new Error(JSON.stringify({ file, task, checked }));
			return { file, task: task.slice(0, 400), checked, shots };
		},
	},
];

/** The scripted provider in use, no task and nothing on top of the editor. */
async function ready(kite) {
	const { js } = kite;
	await closeAll(js);
	await openFolder(kite, "shop");
	await useProvider(js);
	await atRest(js);
	await closeAll(js);
}
