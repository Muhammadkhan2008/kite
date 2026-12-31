import pathsOf from "agent/readPaths";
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
	get_problems: ["error_outline", "Check code"],
	get_changes: ["git", "Look at the changes"],
	start_server: ["play_arrow", "Server"],
	stop_server: ["power_settings_new", "Stop server"],
	list_servers: ["public", "Servers"],
	web_search: ["search", "Web search"],
	read_url: ["public", "Read page"],
	preview_page: ["remove_red_eyevisibility", "Preview"],
	update_plan: ["check_circle_outline", "Plan"],
	run_in_cloud: ["cloud", "Cloud run"],
	vm_start_screen: ["cloud", "Start the VM's screen"],
	vm_screen: ["remove_red_eyevisibility", "Look at the VM's screen"],
	copy_project_to_kite: ["folder-outline", "Copy project to Kite's storage"],
};
/** How the names of tools of outside servers begin, see mcp/agentTool. */
const OUTSIDE = /^(mcp|connect)_/;

/** Icon, verb and target of a tool call, for its card. */
export function toolHead(call, tool) {
	const { icon, verb, target } = describe(call, tool);
	return [
		<span className={`icon ${icon}`}></span>,
		<span className="tool-verb">{verb}</span>,
		<span className="tool-target">{target}</span>,
	];
}

/** The same in words: "Run npm test". */
export function toolText(call, tool) {
	const { verb, target } = describe(call, tool);
	return `${verb} ${target}`.trim();
}

/** What a call is about to do, in full. */
export function argumentPreview(call) {
	const args = call.args || {};
	if (call.command) return `$ ${truncate(call.command, 3000)}`;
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
	if (call.name === "save_skill") return truncate(args.instructions, 3000);
	if (OUTSIDE.test(call.name) && Object.keys(args).length) {
		return truncate(JSON.stringify(args, null, 1), 1500);
	}
	return "";
}

function describe(call, tool) {
	const args = call.args || {};
	const isOutside = OUTSIDE.test(call.name);
	const [icon, verb] = LABELS[call.name] || [
		isOutside ? "extension" : tool?.icon || "code",
		tool?.title(args) || call.name,
	];
	const target =
		isOutside || !(call.name in LABELS)
			? ""
			: args.more_paths
				? pathsOf(args).join(", ")
				: (args.path ??
					(args.command
						? commandTitle(args.command)
						: (args.query ?? args.url)));
	const isProject = /^\.?\/?$/.test(target ?? "");
	return { icon, verb, target: isProject ? "" : String(target) };
}

export function truncate(text, max) {
	return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Also a ready-made tool: `command` is the shell command it made. */
export function isCommand({ name, command }) {
	return name === "run_command" || !!command;
}
