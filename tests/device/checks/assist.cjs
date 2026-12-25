// Help from the AI outside its chat: the commit message, and problems of a
// file. The provider answers from a script.
const { atRest, closeAll, openFolder, useProvider } = require("../app.cjs");
const { type, content } = require("../shell.cjs");

const BROKEN = "const total = (a, b) =>\n\treturn a + b;\n";
const FIXED = "const total = (a, b) => a + b;\n";
const TERMINAL =
	"acode.exec('toggle-terminal-panel'); await sleep(1200); return 1";

module.exports = [
	{
		id: "COMMIT-1",
		title: "The commit message is written from the changes, and committed",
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
				{ text: "docs: write about the second day\n\n- one line more" },
			]);
			await js(
				`acode.exec("toggle-terminal-panel"); await sleep(500);
				acode.exec("toggle-sidebar"); await sleep(700);
				$('.app-icons-container [title="Source control"]').click();
				return await until(() => $$(".sc-file .sc-open").length === 2, 40000) && 1`,
			);
			await kite.tap(".sc-write");
			const message = await js(
				`const box = $(".sc-message");
				return await until(() => !box.readOnly && box.value.includes("one line more") && box.value, 30000);`,
			);
			const shots = [kite.shot("commit-message")];
			const question = provider.requests[0].body.messages.at(-1).content;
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
			const facts = { setup, message, committed, titles, shots };
			const isRight =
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
async function ready({ js }) {
	await closeAll(js);
	await useProvider(js);
	await atRest(js);
	await closeAll(js);
}
