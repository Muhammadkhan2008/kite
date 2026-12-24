import copyToKite from "lib/copyToKite";
import { isPhoneFolder } from "./phoneFolder";
import { kiteFolder, setProject, toTerminalPath } from "./workspace";

/**
 * Takes a project out of the phone's shared storage in the middle of a task.
 * @type {import("./tools").AgentTool}
 */
export default {
	name: "copy_project_to_kite",
	description:
		"Copy this project from the phone's shared storage into Kite's own storage, where npm, virtualenvs, links and programs work, then go on in the copy. node_modules and virtualenvs are left out: install them again there. The original stays unchanged. All paths and commands after this are in the copy.",
	risk: "command",
	isFor: isPhoneFolder,
	parameters: { type: "object", properties: {} },
	title: () => "Copy project to Kite's storage",
	run,
};

async function run(_args, { workspace, moveTo }) {
	const { default: openFolder } = await import("lib/openFolder");
	const target = await kiteFolder();
	const unsaved = editorManager.files
		.filter((it) => it.isUnsaved && it.uri?.startsWith(`${workspace.url}/`))
		.map(({ filename }) => filename);
	const copy = await copyToKite(workspace.url, workspace.name, target);
	openFolder(copy.url, { name: copy.name });
	setProject(copy.url);
	const terminalPath = toTerminalPath(copy.url);
	moveTo({ url: copy.url, name: copy.name, terminalPath });
	return [
		`Copied ${copy.files} files and folders to ${terminalPath}. It is open in Kite and is the project now.`,
		unsaved.length &&
			`Changes in the editor are not in the copy, because they are not saved yet: ${unsaved.join(", ")}.`,
		copy.left && "node_modules and similar folders were left out.",
		"The original is unchanged; tell the user where the copy is.",
	]
		.filter(Boolean)
		.join(" ");
}
