import servers from "runPanel/servers";

/**
 * Agent tools for dev servers. They go through the Run panel, so the user
 * sees each server and Stop ends only the one the agent started.
 * @type {import("./tools").AgentTool[]}
 */
export default [
	{
		name: "start_server",
		isFor: isOnPhone,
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
		isFor: isOnPhone,
		description:
			"Stop a server of this project (started with start_server) by its port. Servers of other projects are refused.",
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
		isFor: isOnPhone,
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
		projectUrl: workspace.url,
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
			? `Running at ${server.url}${server.port === port ? "" : ` (it chose port ${server.port}, not ${port})`}`
			: server.status === "starting"
				? `Started, but nothing answers on port ${port} yet. Check the output; the app may use another port.`
				: `Not running (${server.status}${server.exitCode !== null ? `, exit ${server.exitCode}` : ""}).`;
	return `${reused ? "Already running; reused. " : ""}${state}\n${tail}`;
}

async function stopServer(args, { workspace }) {
	const port = Number(args.port);
	const holding = (item) =>
		item.port === port &&
		["starting", "ready", "stop-unconfirmed"].includes(item.status);
	const server = servers.forProject(workspace.url).find(holding);
	if (!server) {
		const other = servers.list().find(holding);
		return other
			? `Port ${port} belongs to another project ("${other.project}"). Nothing was stopped: only the user can stop it, from the Run panel.`
			: `No running Kite server on port ${port} in this project. Nothing was stopped.`;
	}
	const ok = await servers.stop(server.id);
	return ok
		? `Stopped the server on port ${port}.`
		: `Asked the server on port ${port} to stop, but could not confirm it ended. Do not start it again; tell the user to use Retry stop in the Run panel.`;
}

async function listServers(args, { workspace }) {
	const list = servers.forProject(workspace.url);
	const others = servers.list().length - list.length;
	const note = others
		? `\n(${others} server(s) of other projects are hidden.)`
		: "";
	if (!list.length) return `No servers for this project.${note}`;
	return (
		list
			.map(
				(server) =>
					`:${server.port} ${server.status} ${server.kind === "static" ? "static files" : server.command}\n${server.log.slice(-5).join("\n")}`,
			)
			.join("\n\n") + note
	);
}

function isOnPhone(workspace) {
	return !workspace.vm;
}
