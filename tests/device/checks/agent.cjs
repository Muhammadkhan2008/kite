// The agent with an OpenAI-compatible provider, set up through the settings.
const KEY = "device-check-key-0123456789";
const HOST = process.env.PROVIDER_HOST || "http://10.0.2.2:8791";

module.exports = [
	{
		id: "AI-1",
		title: "A custom provider is set up in the settings and answers the test",
		async run(kite) {
			await openFolder(kite, "shop");
			await settings(kite, `${HOST}/v1`);
			const { js } = kite;
			await row(js, "Test connection");
			const said = await js(
				"return await until(() => { const box = $$('.prompt, .alert').at(-1); return box && !/Testing|Asking/i.test(box.innerText) && box.innerText; }, 40000)",
			);
			const shot = kite.shot("provider-test");
			await closeAll(js);
			return { said, shot, agent: kite.provider.requests[0]?.agent };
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
module.exports.openFolder = openFolder;

async function openFolder({ js, uri }, name) {
	await js(
		`for (const it of [...addedFolder]) it.remove?.();
		await acode.require("openfolder")(data.uri, { name: data.name });
		await sleep(1200);
		return 1;`,
		{ uri: `${uri}/${name}`, name },
	);
}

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

/** Fills in the open prompt and confirms it. */
async function answer(js, value) {
	await js(
		`const input = await until(() => $$(".prompt input, .prompt textarea").at(-1), 10000);
		input.value = data;
		input.dispatchEvent(new Event("input", { bubbles: true }));
		await sleep(200);
		$$(".prompt button[type=submit]").at(-1).click();
		await sleep(900);
		return 1;`,
		value,
	);
}

/** Taps the settings row with this name. */
async function row(js, name) {
	await js(
		`const item = await until(() => $$(".list-item").find((it) => it.offsetParent && it.innerText.trim().startsWith(data)), 10000);
		item.scrollIntoView({ block: "center" });
		item.click();
		await sleep(900);
		return 1;`,
		name,
	);
}

async function closeAll(js) {
	await js(
		"const stack = acode.require('actionStack'); for (let i = 0; i < 6 && stack.length; i++) { stack.pop(); await sleep(350); } return 1",
	);
}

async function ask(js, text) {
	await js(
		`if (!$(".ai-input")?.offsetParent) { acode.exec("ai-chat"); await until(() => $(".ai-input")?.offsetParent); }
		const input = $(".ai-input");
		input.value = data;
		input.dispatchEvent(new Event("input", { bubbles: true }));
		$(".ai-send").click();
		return 1;`,
		text,
	);
}
