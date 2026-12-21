import servers from "runPanel/servers";

/**
 * Agent tools for dev servers. They go through the Run panel, so the user
 * sees each server and Stop ends only the one the agent started.
 * @type {import("./tools").AgentTool[]}
 */
export default [
	{
		name: "start_server",
		description:
			"Start a dev or static server in the project and wait until it answers. It appears in the Run panel. Running it again with the same command reuses the running server. Use kind 'static' to serve the folder's files (no command needed).",
		risk: "command",
		parameters: {
			type: "object",
			properties: {
				command: {
					type: "string",
					description: "Command that starts the server, e.g. npm run dev",
				},
				port: { type: "number", description: "Port the server listens on" },
				kind: { type: "string", enum: ["server", "static"] },
			},
			required: ["port"],
		},
		title: (args) =>
			args.kind === "static"
				? `Serve files on :${args.port}`
				: `Server: ${args.command} (:${args.port})`,
		run: startServer,
	},
	{
		name: "stop_server",
		description:
			"Stop a server you started with start_server, by its port. Never stops anything else.",
		risk: "command",
		parameters: {
			type: "object",
			properties: { port: { type: "number", description: "Its port" } },
			required: ["port"],
		},
		title: (args) => `Stop server :${args.port}`,
		run: stopServer,
	},
	{
		name: "list_servers",
		description:
			"List the servers in the Run panel with status and recent output.",
		risk: "read",
		parameters: { type: "object", properties: {} },
		title: () => "Check servers",
		run: listServers,
	},
];

async function startServer(args, { workspace, signal }) {
	const port = Number(args.port);
	if (!Number.isInteger(port) || port < 1024 || port > 65535) {
		throw new Error("Use a port between 1024 and 65535");
	}
	const { server, reused } = await servers.start({
		project: workspace.name,
		cwd: workspace.terminalPath,
		command: args.command,
		kind: args.kind === "static" ? "static" : "server",
		port,
	});
	const until = Date.now() + 60000;
	while (server.status === "starting" && Date.now() < until) {
		if (signal?.aborted) break;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	const tail = server.log.slice(-15).join("\n");
	const state =
		server.status === "ready"
			? `Running at ${server.url}`
			: server.status === "starting"
				? `Started, but nothing answers on port ${port} yet. Check the output; the app may use another port.`
				: `Not running (${server.status}${server.exitCode !== null ? `, exit ${server.exitCode}` : ""}).`;
	return `${reused ? "Already running; reused. " : ""}${state}\n${tail}`;
}

async function stopServer(args) {
	const server = servers
		.list()
		.find(
			(item) =>
				item.port === Number(args.port) &&
				(item.status === "starting" || item.status === "ready"),
		);
	if (!server)
		return `No running Kite server on port ${args.port}. Nothing was stopped.`;
	const ok = await servers.stop(server.id);
	return ok
		? `Stopped the server on port ${args.port}.`
		: `Asked the server on port ${args.port} to stop, but could not confirm it ended.`;
}

async function listServers() {
	const list = servers.list();
	if (!list.length) return "No servers in the Run panel.";
	return list
		.map(
			(server) =>
				`:${server.port} ${server.status} ${server.kind === "static" ? "static files" : server.command} (${server.project}, ${server.cwd})\n${server.log.slice(-5).join("\n")}`,
		)
		.join("\n\n");
}
