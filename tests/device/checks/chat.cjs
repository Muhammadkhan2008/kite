// The agent's chat and the inline edit, with a real finger and keyboard.
const {
	ask,
	atRest,
	closeAll,
	openFolder,
	says,
	useProvider,
} = require("../app.cjs");
const { typeText } = require("../shade.cjs");
const LIST = ".ai-messages:not([hidden])";
const SOURCE = `import { cart } from "./cart.js";

export function total(items) {
  let sum = 0;
  for (let i = 0; i <= items.length; i++) {
    sum += items[i].price;
  }
  return sum;
}
`;
const BETTER = `export function total(items) {
  return items.reduce((sum, { price }) => sum + price, 0);
}`;

module.exports = [
	{
		id: "PLAN-1",
		title: "The agent plans without changing anything, and builds after a tap",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite, "plan");
			const file = `${dir}/shop/planned.txt`;
			const write = {
				tool: "write_file",
				args: { path: "planned.txt", content: "built\n" },
			};
			const exists = () => sh(`[ -e ${file} ] && cat ${file} || echo none`);
			provider.play([
				write,
				{ text: "1. Make planned.txt.\n2. Look at it." },
				write,
				{ text: "It is built." },
			]);
			await ask(js, "Make a file");
			await says(js, "Look at it.");
			await kite.sleep(800);
			const shots = [kite.shot("plan")];
			const before = exists();
			const [first] = provider.requests;
			const offered = (first.body.tools || []).map((it) => it.function.name);
			await kite.tap(".ai-offer .ai-notice-action", "Build it");
			await says(js, "It is built.");
			await kite.sleep(800);
			shots.push(kite.shot("plan-built"));
			const after = exists();
			const mode = await js(
				"return [acode.require('settings').value.ai.permissionMode, !!$('.ai-offer')]",
			);
			const facts = { before, after, mode, offered, shots };
			if (
				before !== "none" ||
				after !== "built" ||
				mode.join() !== "edits,false" ||
				offered.includes("write_file") ||
				!offered.includes("read_file")
			)
				throw new Error(JSON.stringify(facts));
			return facts;
		},
	},
	{
		id: "APPLY-1",
		title: "The code of an answer in Ask goes into the project with one tap",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite);
			await js("acode.exec('ai-chat'); await sleep(900); return 1");
			await kite.tap('.ai-segment [data-mode="ask"]');
			const answer =
				"Make a file:\n```js src/hello.js\nexport const hello = 1;\n```";
			provider.play([
				{ text: answer },
				{
					tool: "write_file",
					args: { path: "src/hello.js", content: "export const hello = 1;\n" },
				},
				{ text: "It is in src/hello.js." },
			]);
			await js(
				"const box = $('.ai-input'); box.value = data; box.dispatchEvent(new Event('input')); $('.ai-send').click(); return 1",
				"How do I say hello?",
			);
			await js(
				"return await until(() => $('.ai-apply')?.offsetParent, 30000) && await sleep(600), 1",
			);
			const shots = [kite.shot("ask-answer")];
			const chips = await js(
				"$$('.ai-chip').filter((it) => it.offsetParent).map((it) => it.innerText.trim())",
			);
			await js("$('.ai-input').value = 'half a thought'; return 1");
			await kite.tap(".ai-apply");
			await says(js, "It is in src/hello.js.");
			await kite.sleep(800);
			shots.push(kite.shot("answer-applied"));
			const box = await js("$('.ai-input').value");
			const task = JSON.stringify(provider.requests[1].body.messages.at(-1));
			const file = sh(`cat ${dir}/shop/src/hello.js`);
			await js("$('.ai-input').value = ''; return 1");
			const facts = { file, box, chips, shots };
			if (
				file !== "export const hello = 1;" ||
				chips.includes("Auto-edit") ||
				box !== "half a thought" ||
				!task.includes("How do I say hello?") ||
				!task.includes("src/hello.js")
			)
				throw new Error(JSON.stringify({ ...facts, task }));
			return facts;
		},
	},
	{
		id: "CHAT-1",
		title:
			"Back to an earlier message: the files are as before it, the words are in the box",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite);
			const file = `${dir}/shop/title.html`;
			const write = (content) => ({
				tool: "write_file",
				args: { path: "title.html", content },
			});
			provider.play([
				write("<h1>Blue</h1>\n"),
				{ text: "It is blue." },
				write("<h1>Red</h1>\n"),
				{ text: "It is red." },
			]);
			await ask(js, "Make it blue");
			await says(js, "It is blue.");
			await ask(js, "Make it red");
			await says(js, "It is red.");
			await kite.sleep(1500);
			const before = sh(`cat ${file}`);
			await js(
				`const all = $$(data + " .ai-message.user .edit"); all.at(-1).id = "edit-last"; return all.length`,
				LIST,
			);
			await kite.tap("#edit-last");
			await js("return await until(() => $('.prompt.select li'), 8000) && 1");
			const shots = [kite.shot("go-back-question")];
			await kite.tap(".prompt.select li");
			await kite.sleep(2000);
			const after = sh(`cat ${file}`);
			const chat = await js(
				"return { box: $('.ai-input').value, text: $(data).innerText }",
				LIST,
			);
			shots.push(kite.shot("went-back"));
			const seen = { before, after, chat, shots };
			if (
				before !== "<h1>Red</h1>" ||
				after !== "<h1>Blue</h1>" ||
				chat.box !== "Make it red" ||
				chat.text.includes("It is red.") ||
				!chat.text.includes("It is blue.")
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "CHAT-2",
		title: "@ lists the project's files while the keyboard stays open",
		seconds: 100,
		async run(kite) {
			const { js, provider } = kite;
			await ready(kite);
			await js("acode.exec('ai-chat'); await sleep(900); return 1");
			await kite.tap(".ai-at");
			await js("return await until(() => $('.ai-mention'), 10000) && 1");
			await kite.sleep(1500);
			const shots = [kite.shot("mention-list")];
			typeText(kite, "app");
			await kite.sleep(1200);
			const rows = await js(
				"$$('.ai-mention').map((it) => it.innerText.replace(/\\n+/g, ' | '))",
			);
			const fits = await js(
				"const box = $('.ai-mentions').getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth",
			);
			await kite.tap(".ai-mention", "app.js");
			typeText(kite, "needs a total");
			await kite.sleep(1200);
			const text = await js("$('.ai-input').value");
			const keyboard = kite.keyboardShown();
			const project = await js(
				"$('.ai-composer .folder-outline').nextElementSibling.textContent",
			);
			shots.push(kite.shot("mention-taken"));
			provider.play([{ text: "I read the file." }]);
			await kite.tap(".ai-send");
			await says(js, "I read the file.");
			const seen = { rows, fits, text, keyboard, project, shots };
			if (
				project !== "shop" ||
				!rows[0]?.includes("app.js") ||
				!fits ||
				!keyboard ||
				!/^@\S*app\.js needs a total$/.test(text)
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "CMD-1",
		title: "/ lists the commands, and the model reads what one stands for",
		seconds: 100,
		async run(kite) {
			const { js, dir, provider, sh } = kite;
			await ready(kite);
			sh(
				`mkdir -p ${dir}/shop/.kite/commands; echo 'Run deploy.sh for $1.' > ${dir}/shop/.kite/commands/deploy.md`,
			);
			await js("acode.exec('ai-chat'); await sleep(900); return 1");
			await kite.tap(".ai-input");
			await kite.sleep(800);
			typeText(kite, "/");
			await js("return await until(() => $('.ai-mention'), 10000) && 1");
			await kite.sleep(1500);
			const rows = await js(
				"$$('.ai-mention').filter((it) => it.offsetParent).map((it) => it.innerText.replace(/\\s+/g, ' ').trim())",
			);
			const shots = [kite.shot("command-list")];
			await kite.tap(".ai-mention", "/deploy");
			typeText(kite, "staging");
			await kite.sleep(1000);
			const text = await js("$('.ai-input').value");
			provider.play([{ text: "It is online." }]);
			await kite.tap(".ai-send");
			await says(js, "It is online.");
			const { messages } = provider.requests.at(-1).body;
			const sent = JSON.stringify(messages.at(-1).content);
			shots.push(kite.shot("command-sent"));
			const seen = { rows, text, sent: sent.slice(0, 80), shots };
			if (
				!rows[0]?.startsWith("/deploy Run deploy.sh") ||
				!rows.some((it) => it.startsWith("/review")) ||
				text !== "/deploy staging" ||
				!sent.includes("Run deploy.sh for staging.")
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "CHAT-3",
		title: "Words sent while the agent works reach it after its step",
		seconds: 120,
		async run(kite) {
			const { js, provider } = kite;
			await ready(kite);
			provider.play([
				{
					tool: "write_file",
					args: { path: "said.txt", content: "1\n" },
					wait: 15000,
				},
				{ text: "I heard you.", wait: 1000 },
			]);
			await ask(js, "Start the work");
			await kite.tap(".ai-input");
			typeText(kite, "Make it green");
			await kite.sleep(1000);
			const buttons = await js(
				"return { send: !!$('.ai-send').offsetParent, stop: !!$('.ai-stop').offsetParent, wider: $('.ai-toolbar').scrollWidth - $('.ai-toolbar').clientWidth }",
			);
			await kite.tap(".ai-send");
			const waits = await js(
				"$('.ai-words')?.innerText.replace(/\\n+/g, ' | ') || ''",
			);
			const shot = kite.shot("said-while-working");
			await says(js, "I heard you.");
			const { messages } = provider.requests.at(-1).body;
			const heard = messages
				.filter((it) => it.role === "user")
				.map((it) => JSON.stringify(it.content));
			const seen = {
				buttons,
				waits,
				heard: heard.slice(-2).map((it) => it.slice(-160)),
				shot,
			};
			if (
				!buttons.send ||
				!buttons.stop ||
				buttons.wider > 1 ||
				!waits.includes("Make it green") ||
				!heard.at(-1).includes("Make it green")
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "CHAT-4",
		title:
			"A command shows its output and time while it runs; a failed one looks failed",
		seconds: 120,
		async run(kite) {
			const { js, provider } = kite;
			await ready(kite, "auto");
			provider.play([
				{
					tool: "run_command",
					args: {
						command: "for i in 1 2 3 4 5 6; do echo line-$i; sleep 1; done",
					},
				},
				{ tool: "run_command", args: { command: "echo oops >&2; exit 3" } },
				{ text: "One of them failed." },
			]);
			await ask(js, "Run two commands");
			const live = await js(
				"return await until(() => { const text = $$('.tool-live').at(-1)?.innerText || ''; return /line-3/.test(text) && !/line-6/.test(text) && text; }, 40000)",
			);
			const time = await js("$$('.tool-time').at(-1)?.innerText || ''");
			const shots = [kite.shot("command-live")];
			await says(js, "One of them failed.");
			await kite.sleep(800);
			const steps = await js(
				`return [...$(data).querySelectorAll(".tool-card, .ai-steps")].slice(-4).map((it) => it.className + " :: " + it.innerText.replace(/\\n+/g, " | ").slice(0, 120))`,
				LIST,
			);
			shots.push(kite.shot("command-failed"));
			const seen = { live, time, steps, shots };
			if (!/\d/.test(time) || !steps.some((it) => /fail|error/i.test(it)))
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "EDIT-2",
		title:
			"Edit with AI: say it, see the diff over the keyboard, use it, undo it",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, uri, provider } = kite;
			await ready(kite);
			sh(`cat > ${dir}/shop/total.js <<'END'\n${SOURCE}END`);
			await js(
				`await acode.require("openFile")(data, { render: true });
				await until(() => editorManager.activeFile.uri === data && editorManager.activeFile.loaded, 20000);
				const view = editorManager.editor;
				view.focus();
				view.dispatch({ selection: { anchor: view.state.doc.line(3).from, head: view.state.doc.line(9).to } });
				await sleep(700);
				return 1;`,
				`${uri}/shop/total.js`,
			);
			provider.play([
				{ text: `<new_code>\n${BETTER}\n</new_code>`, wait: 1500 },
			]);
			await js(
				"acode.require('selectionMenu')().find(({ id }) => id === 'ai-edit').onclick(); return await until(() => $('.inline-edit'), 8000) && 1",
			);
			await kite.tap(".edit-input");
			typeText(kite, "Shorter please");
			await kite.sleep(1500);
			const place = () =>
				js(
					"const box = $('.inline-edit').getBoundingClientRect(); return { top: Math.round(box.top), bottom: Math.round(box.bottom - innerHeight), right: Math.round(box.right - innerWidth) }",
				);
			const typing = { ...(await place()), keyboard: kite.keyboardShown() };
			const shots = [kite.shot("edit-question")];
			await kite.tap(".edit-send");
			await js(
				"return await until(() => !$('.edit-result').hidden, 20000) && 1",
			);
			await kite.sleep(600);
			const answered = await place();
			const diff = await js("$('.ai-diff').innerText");
			shots.push(kite.shot("edit-diff"));
			await kite.tap(".edit-result .use");
			const text = "editorManager.editor.state.doc.toString()";
			const used = await js(text);
			await js("acode.execCommand('undo'); await sleep(300); return 1");
			const undone = (await js(text)) === SOURCE;
			const seen = { typing, answered, diff, used, undone, shots };
			const isInside = ({ top, bottom, right }) =>
				top >= 0 && bottom <= 1 && right <= 1;
			if (
				!isInside(typing) ||
				!isInside(answered) ||
				!typing.keyboard ||
				!used.includes(BETTER) ||
				used.includes("let sum") ||
				!undone
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
];

async function ready(kite, permissionMode) {
	const { js } = kite;
	await closeAll(js);
	await openFolder(kite, "shop");
	await useProvider(js, permissionMode);
	await atRest(js);
}
