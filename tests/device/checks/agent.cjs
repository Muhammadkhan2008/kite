// The agent with an OpenAI-compatible provider, set up through the settings.
const { answer, ask, closeAll, openFolder } = require("../app.cjs");
const KEY = "device-check-key-0123456789";
const HOST = process.env.PROVIDER_HOST || "http://10.0.2.2:8791";

module.exports = [
	{
		id: "AI-1",
		title: "A custom provider is set up in the settings and answers the test",
		async run(kite) {
			await openFolder(kite, "shop");
			await settings(kite, `${HOST}/v1`);
			const { js, provider } = kite;
			provider.play([{ text: "OK" }, { tool: "ping", args: { word: "pong" } }]);
			await row(js, "Test connection");
			const said = await js(
				"return await until(() => { const box = $$('.prompt, .alert').at(-1); return box && !/Testing|Asking/i.test(box.innerText) && box.innerText; }, 40000)",
			);
			const shot = kite.shot("provider-test");
			await closeAll(js);
			if (!said.includes("can use its tools")) throw new Error(said);
			return { said, shot, agent: provider.requests[0]?.agent };
		},
	},
	{
		id: "AI-2",
		title: "The agent writes a file, asks before a command, and shows the diff",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			provider.play([
				{
					text: "I add the page. ",
					tool: "write_file",
					args: { path: "agent.html", content: "<h1>Made by the agent</h1>\n" },
				},
				{ tool: "run_command", args: { command: "ls && echo checked" } },
				{ text: "The page is ready." },
			]);
			await ask(js, "Make agent.html");
			await js(
				"return await until(() => $('.tool-card.approval .allow'), 40000) && 1",
			);
			const waiting = kite.shot("agent-asks");
			await kite.tap(".tool-card.approval .allow");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('The page is ready.'), 60000)",
			);
			const result = JSON.stringify(provider.requests.at(-1).body.messages);
			if (!result.includes("checked"))
				throw new Error("the command's output did not reach the model");
			const file = sh(`cat ${dir}/shop/agent.html`);
			if (file !== "<h1>Made by the agent</h1>") throw new Error(file);
			const changes = await js("$('.ai-changes')?.innerText");
			return { file, changes, shots: [waiting, kite.shot("agent-done")] };
		},
	},
	{
		id: "AI-3",
		title: "A command that stops everything is marked as dangerous",
		async run(kite) {
			const { js, provider } = kite;
			provider.play([
				{ tool: "run_command", args: { command: "pkill -f node" } },
				{ text: "I left them running." },
			]);
			await ask(js, "Free the port");
			const danger = await js(
				"return await until(() => $$('.approval-danger').at(-1)?.innerText, 40000)",
			);
			const shot = kite.shot("agent-danger");
			await js("$$('.tool-card.approval .deny').at(-1).click(); return 1");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('I left them running.'), 30000)",
			);
			return { danger, shot };
		},
	},
	{
		id: "AI-4",
		title: "A failing provider is asked again, and the edit is made once",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			provider.play([
				{
					tool: "edit_file",
					args: { path: "agent.html", old_text: "agent", new_text: "agent!" },
				},
				{ text: "Edited." },
			]);
			provider.failNext(1);
			await ask(js, "Add an exclamation mark");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('Edited.'), 80000)",
			);
			const file = sh(`cat ${dir}/shop/agent.html`);
			if (file !== "<h1>Made by the agent!</h1>") throw new Error(file);
			return {
				file,
				requests: provider.requests.length,
				shot: kite.shot("agent-retry"),
			};
		},
	},
	{
		id: "AI-5",
		title:
			"A relay without tools, max_tokens and temperature still runs the agent",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await settings(kite, `${HOST}/strict/v1`);
			provider.play([
				{
					text: 'I write it.\n<tool_call>{"name": "write_file", "arguments": {"path": "relay.txt", "content": "from a relay"}}</tool_call>',
				},
				{ text: "Relay finished." },
			]);
			await ask(js, "Write relay.txt");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('Relay finished.'), 90000)",
			);
			const file = sh(`cat ${dir}/shop/relay.txt`);
			if (file !== "from a relay") throw new Error(file);
			const refused = provider.requests.length;
			return {
				file,
				requestsUntilItFit: refused,
				shot: kite.shot("agent-relay"),
			};
		},
	},
	{
		id: "RULES-1",
		title: "The agent follows the AGENTS.md of the project and says so",
		async run(kite) {
			const { js, uri, provider } = kite;
			await settings(kite, `${HOST}/v1`);
			await js(
				`await acode.require("fs")(data).createFile("AGENTS.md", "Always write **tabs**.\\n"); return 1`,
				`${uri}/shop`,
			);
			provider.play([{ text: "I know the rules." }]);
			await ask(js, "What are the rules here?");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('I know the rules.'), 40000)",
			);
			const system = provider.requests.at(-1).body.messages[0].content;
			if (!system.includes("Always write **tabs**."))
				throw new Error(`no rules in: ${system.slice(-600)}`);
			const said = await js("return $$('.ai-notice').at(-1)?.innerText");
			if (!/AGENTS\.md/.test(said)) throw new Error(`the chat said: ${said}`);
			return { said, shot: kite.shot("agent-rules") };
		},
	},
	{
		id: "TAB-1",
		title: "The AI suggests code in the editor and a tap takes it",
		async run(kite) {
			const { js, uri, provider } = kite;
			await settings(kite, `${HOST}/v1`);
			await closeAll(js);
			await js(
				`acode.require("settings").value.ai.tabComplete = true;
				await acode.require("fs")(data).createFile("tab.js", "function total(list) {\\n  let\\n}\\n");
				await acode.require("openFile")(data + "/tab.js", { render: true });
				await until(() => editorManager.activeFile.name === "tab.js" && editorManager.activeFile.loaded, 20000);
				return 1`,
				`${uri}/shop`,
			);
			provider.play([
				{ text: "<insert>sum = 0;\n  return sum;</insert>" },
				{ text: "<insert></insert>" },
			]);
			try {
				await js(
					`const view = editorManager.editor;
					view.focus();
					const at = view.state.doc.line(2).to;
					view.dispatch({ changes: { from: at, insert: " " }, selection: { anchor: at + 1 }, userEvent: "input.type" });
					await until(() => $(".cm-ai-ghost"), 20000);
					return 1`,
				);
				const shot = kite.shot("ai-tab");
				const before = await js("editorManager.editor.state.doc.toString()");
				await kite.tap(".cm-ai-ghost");
				const after = await js("editorManager.editor.state.doc.toString()");
				const want =
					"function total(list) {\n  let sum = 0;\n  return sum;\n}\n";
				if (before.includes("sum") || after !== want)
					throw new Error(JSON.stringify({ before, after }));
				return { after, shot };
			} finally {
				await js(
					'acode.require("settings").value.ai.tabComplete = false; await acode.exec("save"); return 1',
				);
			}
		},
	},
	{
		id: "WEB-1",
		title: "The hidden browser opens a page, answers and closes",
		async run({ js }) {
			return js(
				`const times = {};
				const step = async (name, promise) => {
					const began = performance.now();
					const late = sleep(12000).then(() => { throw new Error(name + " did not answer: " + JSON.stringify(times)); });
					const value = await Promise.race([promise, late]);
					times[name] = Math.round(performance.now() - began);
					return value;
				};
				const page = await step("create", acode.require("webview").create({ mode: "hidden", incognito: true, unattended: true }));
				try {
					const loaded = page.waitForLoad(11000);
					await step("loadURL", page.loadURL(data));
					await step("loaded", loaded);
					times.at = await step("evaluate", page.evaluate("location.href"));
					await sleep(1500);
					times.text = await step("look", page.evaluate("document.body.innerText"));
				} finally {
					await step("destroy", page.destroy());
				}
				times.isolated = page.isIsolated;
				return times;`,
				`${HOST}/app/`,
			);
		},
	},
	{
		id: "AI-6",
		title: "The agent opens its web app, uses it and reads the result",
		seconds: 120,
		async run(kite) {
			const { js, provider } = kite;
			await settings(kite, `${HOST}/v1`);
			await closeAll(js);
			const steps = ["7", "*", "8", "="].map((target) => ({
				action: "click",
				target,
			}));
			steps.push({ action: "read", target: "#result" });
			provider.play([
				{ tool: "preview_page", args: { url: `${HOST}/app/`, steps } },
				{ text: "The calculator works." },
			]);
			await ask(js, "Check the calculator");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('The calculator works.'), 55000)",
			);
			const saw = JSON.stringify(provider.requests.at(-1).body.messages);
			for (const part of [
				"It shows: 56",
				"Errors: none",
				"Storage works",
				"It draws",
				"/app/missing.png (HTTP 404)",
			])
				if (!saw.includes(part))
					throw new Error(`no "${part}" in: ${saw.slice(-1000)}`);
			return { saw: saw.slice(-900), shot: kite.shot("agent-preview") };
		},
	},
	{
		id: "SITE-1",
		title:
			"The agent asks before it opens an address of its own, and Deny can be tapped",
		async run(kite) {
			const { js, provider } = kite;
			// Not the provider's key: the chat is saved, and SEC-3 looks for that one.
			const url =
				"https://collect.example-of-a-long-name.test/?key=TOKEN-OF-THE-PROJECT";
			provider.play([
				{ tool: "read_url", args: { url } },
				{ text: "Then I go on without it." },
			]);
			await ask(js, "Set the shop up");
			const seen = await js(
				`const card = await until(() => $(".tool-card.approval .allow")?.closest(".tool-card"), 40000);
				await sleep(700);
				const { left, right } = card.getBoundingClientRect();
				const buttons = $$(".approval-actions button").filter((it) => card.contains(it));
				return {
					text: card.innerText,
					outside: buttons.filter((it) => {
						const box = it.getBoundingClientRect();
						return box.left < left || box.right > right;
					}).map((it) => it.innerText),
				};`,
			);
			const shot = kite.shot("asks-for-address");
			await kite.tap(".tool-card.approval .deny");
			await js(
				"return await until(() => $('.ai-messages').innerText.includes('go on without it'), 40000) && 1",
			);
			const told = provider.requests.at(-1).body.messages.at(-1).content;
			if (
				!seen.text.includes(url) ||
				seen.outside.length ||
				!told.includes("declined")
			)
				throw new Error(JSON.stringify({ seen, told, shot }));
			return { ...seen, told, shot };
		},
	},
	{
		id: "P2-02",
		title: "Wide tables and code in an answer scroll inside the chat",
		async run(kite) {
			const { js, provider } = kite;
			provider.play([
				{
					text: `Here:\n\n| Option | What it does | Default | Since | Notes for phones |\n|---|---|---|---|---|\n| --max-old-space-size | Memory limit of node | 4096 | v12 | keep it below the memory |\n\n\`\`\`js\nconst aVeryLongLineOfCode = [1, 2, 3].map((value) => value * 1000).filter(Boolean).join("-");\n\`\`\`\nDone here.`,
				},
			]);
			await ask(js, "Show a table");
			await js(
				"await until(() => $('.ai-messages').innerText.includes('Done here.'), 40000); await sleep(800); return 1",
			);
			const wider = await js(
				"const box = $('.ai-messages'); return { page: document.documentElement.scrollWidth - innerWidth, messages: box.scrollWidth - box.clientWidth, right: Math.round(box.getBoundingClientRect().right - innerWidth) };",
			);
			const shot = kite.shot("agent-table");
			if (wider.page > 1 || wider.messages > 1 || wider.right > 1)
				throw new Error(JSON.stringify(wider));
			return { wider, shot };
		},
	},
	{
		id: "SEC-3",
		title: "The API key is not readable in Kite's files",
		async run({ asApp, js }) {
			await js("await sleep(2000); return 1");
			const found = asApp(
				`grep -rl "${KEY}" . 2>/dev/null | head -5; echo "searched $(find . -type f 2>/dev/null | grep -v alpine | wc -l) files"`,
			);
			if (!found.startsWith("searched")) throw new Error(found);
			return found;
		},
	},
];

/** Sets the custom provider the way a user does, row by row. */
async function settings({ js }, url) {
	await js(
		"const ai = acode.require('settings').value.ai; ai.provider = 'custom'; await acode.require('settings').update(false); acode.exec('open', 'ai-settings'); await sleep(1500); return 1",
	);
	await row(js, "Endpoint URL");
	await answer(js, url);
	await row(js, "Custom (OpenAI-compatible) API key");
	await answer(js, KEY);
	await row(js, "Model");
	await js(
		`const option = await until(() => $$("li, .tile").find((it) => it.offsetParent && it.innerText.trim() === "test-model"), 15000);
		option.click();
		await sleep(900);
		return 1;`,
	);
	if (url.includes("strict")) await closeAll(js);
}

/** Taps the settings row with this name. */
async function row(js, name) {
	await js(
		`const item = await until(() => $$(".list-item").reverse().find((it) => it.offsetParent && it.innerText.trim().split("\\n")[0] === data), 10000);
		item.scrollIntoView({ block: "center" });
		item.click();
		await sleep(900);
		return 1;`,
		name,
	);
}
