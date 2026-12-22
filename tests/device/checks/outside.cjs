// The agent uses tools of outside servers (Model Context Protocol).
const { answer, ask, closeAll, openFolder, says } = require("../app.cjs");
const HOST = process.env.PROVIDER_HOST || "http://10.0.2.2:8791";
const TOKEN = "outside-check-token";

/** A server in plain shell, so it runs before anything is installed. */
const PROGRAM = `echo starting >&2
while IFS= read -r line; do
	id=$(printf '%s' "$line" | sed -n 's/.*"id":\\([0-9]*\\).*/\\1/p')
	say() { printf '{"jsonrpc":"2.0","id":%s,"result":%s}\\n' "$id" "$1"; }
	case "$line" in
	*'"initialize"'*) say '{"protocolVersion":"2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"sh","version":"1"}}' ;;
	*'"tools/list"'*) say '{"tools":[{"name":"where","description":"Says where it runs","inputSchema":{"type":"object"}}]}' ;;
	*'"tools/call"'*) say '{"content":[{"type":"text","text":"'"$WHO on $(. /etc/os-release; echo "$ID") in $(pwd)"'"}]}' ;;
	esac
done
`;

module.exports = [
	{
		id: "MCP-1",
		title:
			"A server at an address is added, and the agent asks before it uses it",
		seconds: 120,
		async run(kite) {
			const { js, provider } = kite;
			const { serve } = await import("../../helpers/mcpServer.mjs");
			const server = await serve({ stream: true, token: TOKEN });
			try {
				await openFolder(kite, "shop");
				await useProvider(js);
				const { hostname } = new URL(HOST);
				const { port } = new URL(server.url);
				await open(js, "Add a server at an address");
				await answer(js, `http://${hostname}:${port}/mcp`);
				await answer(js, TOKEN);
				await answer(js, "numbers");
				const offered = await alertText(js);
				const offers = kite.shot("outside-tools");
				await closeAll(js);
				provider.play([
					{ tool: "mcp_numbers_add", args: { a: "20", b: 22 } },
					{ text: "The sum is there." },
				]);
				await ask(js, "Add 20 and 22");
				await js(
					"return await until(() => $('.tool-card.approval .allow'), 40000) && 1",
				);
				const asked = await js(
					"return $('.tool-card.approval .allow').closest('.tool-card').innerText",
				);
				const shot = kite.shot("outside-approval");
				await kite.tap(".tool-card.approval .allow");
				await says(js, "The sum is there.");
				const told = lastResult(provider);
				if (
					!offered.includes("Add numbers: Adds two numbers") ||
					!asked.includes(`${hostname}:${port}`) ||
					told !== "42"
				)
					throw new Error(JSON.stringify({ offered, asked, told }));
				return { offered, asked, told, offers, shot };
			} finally {
				server.stop();
				await forget(js, "numbers");
			}
		},
	},
	{
		id: "MCP-2",
		title: "A server that is a program runs in the terminal, in the project",
		seconds: 150,
		async run(kite) {
			const { js, uri, provider } = kite;
			await openFolder(kite, "shop");
			await useProvider(js);
			await js(
				"await acode.require('fs')(data.folder).createFile('server.sh', data.text); return 1",
				{ folder: `${uri}/shop`, text: PROGRAM },
			);
			const config = {
				command: "sh",
				args: ["server.sh"],
				env: { WHO: "it's me" },
			};
			try {
				await open(js, "Paste a configuration");
				await answer(js, JSON.stringify({ mcpServers: { shell: config } }));
				const warning = await js(
					"return await until(() => { const box = $$('.prompt').at(-1); return /your files/.test(box?.innerText) && box.innerText; }, 10000)",
				);
				await js("$$('.prompt button').at(-1).click(); return 1");
				const offered = await alertText(js);
				await closeAll(js);
				provider.play([
					{ tool: "mcp_shell_where", args: {} },
					{ text: "Now I know." },
				]);
				await ask(js, "Where does it run?");
				await kite.tap(".tool-card.approval .allow");
				await says(js, "Now I know.");
				const told = lastResult(provider);
				if (!/^it's me on alpine in .*\/Kite-check\/shop$/.test(told))
					throw new Error(JSON.stringify({ warning, offered, told }));
				return { warning, offered, told, shot: kite.shot("outside-program") };
			} finally {
				await forget(js, "shell");
			}
		},
	},
];

async function useProvider(js) {
	await js(
		`const settings = acode.require("settings");
		const { ai } = settings.value;
		settings.value.ai = { ...ai, enabled: true, provider: "custom", permissionMode: "edits", baseUrls: { ...ai.baseUrls, custom: data }, models: { ...ai.models, custom: "test-model" } };
		await settings.update(false);
		return 1;`,
		`${HOST}/v1`,
	);
}

/** Opens the page of outside tools and taps one of its rows. */
async function open(js, row) {
	await js(
		`await acode.exec("open", "outside-tools");
		const item = await until(() => $$(".list-item").reverse().find((it) => it.offsetParent && it.innerText.trim().toLowerCase().startsWith(data.toLowerCase())), 10000);
		item.click();
		await sleep(900);
		return 1;`,
		row,
	);
}

/** Waits for the box that lists the server's tools. */
function alertText(js) {
	return js(
		"return await until(() => $('.prompt.alert:not(#__loader) .message')?.innerText, 50000)",
	);
}

function lastResult(provider) {
	const { messages } = provider.requests.at(-1).body;
	return messages.findLast((it) => it.role === "tool")?.content;
}

/** Takes the server out again, the way a user does. */
async function forget(js, name) {
	await closeAll(js);
	await open(js, name);
	await js(
		`(await until(() => $$(".prompt li, .prompt .tile").find((it) => it.innerText.trim() === "Remove"), 8000)).click();
		await sleep(700);
		$$(".prompt button").at(-1).click();
		await sleep(700);
		return 1;`,
	);
	await closeAll(js);
}
