import commandTitle from "./commandTitle";

const LABELS = {
	list_files: ["folder-outline", "List files"],
	read_file: ["document-text-outline", "Read"],
	write_file: ["document-add-outline", "Write"],
	edit_file: ["edit", "Edit"],
	delete_path: ["delete_outline", "Delete"],
	search_text: ["search", "Search"],
	run_command: ["terminal", "Run"],
	start_in_terminal: ["square-terminal", "Terminal"],
	open_file: ["launchopen_in_new", "Open"],
	get_editor_state: ["code", "Check editor"],
	start_server: ["play_arrow", "Server"],
	stop_server: ["power_settings_new", "Stop server"],
	list_servers: ["public", "Servers"],
	web_search: ["search", "Web search"],
	read_url: ["public", "Read page"],
	preview_page: ["remove_red_eyevisibility", "Preview"],
	update_plan: ["check_circle_outline", "Plan"],
	copy_project_to_kite: ["folder-outline", "Copy project to Kite's storage"],
};
/** How the names of tools of outside servers begin, see mcp/agentTool. */
const OUTSIDE = "mcp_";

/** Icon, verb and target of a tool call, for its card. */
export function toolHead(call, tool) {
	const args = call.args || {};
	const [icon, verb] = LABELS[call.name] || [
		call.name.startsWith(OUTSIDE) ? "extension" : "code",
		call.name,
	];
	const target = call.name.startsWith(OUTSIDE)
		? ""
		: (args.path ??
			(args.command ? commandTitle(args.command) : (args.query ?? args.url)));
	const fallback = !LABELS[call.name] && tool ? tool.title(args) : "";
	return [
		<span className={`icon ${icon}`}></span>,
		<span className="tool-verb">{fallback || verb}</span>,
		<span className="tool-target">{String(target ?? "")}</span>,
	];
}

/** What a call is about to do, in full. */
export function argumentPreview(call) {
	const args = call.args || {};
	if (call.name === "write_file") return truncate(args.content || "", 1500);
	if (call.name === "edit_file") {
		return `- ${truncate(args.old_text || "", 600)}\n+ ${truncate(args.new_text || "", 600)}`;
	}
	if (call.name === "run_command" || call.name === "start_in_terminal") {
		return `$ ${args.command}`;
	}
	if (call.name === "start_server") {
		return args.kind === "static"
			? `Serve the project's files on 127.0.0.1:${args.port}`
			: `$ ${args.command}\nPort ${args.port} (127.0.0.1)`;
	}
	if (call.name.startsWith(OUTSIDE) && Object.keys(args).length) {
		return truncate(JSON.stringify(args, null, 1), 1500);
	}
	return "";
}

export function truncate(text, max) {
	return text.length > max ? `${text.slice(0, max)}…` : text;
}
