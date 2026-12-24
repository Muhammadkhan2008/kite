import allFilesAccess from "lib/allFilesAccess";

/** Tools whose work happens in Alpine, in the project's folder. */
const IN_TERMINAL = new Set([
	"run_command",
	"start_server",
	"start_in_terminal",
]);
const REFUSED =
	/EPERM|EACCES|operation not permitted|permission denied|cannot (create|open|change)/i;

/**
 * Projects in the phone's shared storage. Android lets no program in there
 * without "All files access", and the storage itself knows no links and runs
 * no programs, so npm packages and virtualenvs break in it.
 * @param {{terminalPath: string|null}} workspace
 */
export function isPhoneFolder(workspace) {
	return /^\/(sdcard|storage)(\/|$)/.test(workspace.terminalPath || "");
}

/** Whether Android would refuse what this tool does in the project. */
export async function lacksAccess(toolName, workspace) {
	if (!IN_TERMINAL.has(toolName) || !isPhoneFolder(workspace)) return false;
	return (await allFilesAccess()).state === "missing";
}

/** What the model has to know before it plans the work in such a folder. */
export function phoneFolderRules(workspace) {
	if (!isPhoneFolder(workspace)) return "";
	return "This project is in the phone's shared storage. Plain files, git, Python scripts and static pages work there. Symbolic links, chmod and running programs from the folder do not, so npm, pnpm and yarn packages, virtualenvs and compiled programs break. When the task needs one of these, call copy_project_to_kite before you install anything, and go on in the copy.";
}

/** Says why the phone refused, next to an error the model cannot explain. */
export function phoneFolderHint(content, workspace, hasNoAccess) {
	if (!isPhoneFolder(workspace) || !REFUSED.test(content)) return "";
	return hasNoAccess
		? `\n\n[Kite: Android refused this: "All files access" is off for Kite and the user did not turn it on now. Commands cannot use ${workspace.terminalPath} without it, so do not try again. write_file and edit_file still work; or call copy_project_to_kite and run commands in the copy.]`
		: "\n\n[Kite: the phone's shared storage has no symbolic links and runs no programs. Do not work around it: call copy_project_to_kite and go on in the copy.]";
}
