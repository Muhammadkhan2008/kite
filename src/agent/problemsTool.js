import fsOperation from "fileSystem";
import checkFile from "lib/checkFile";
import { problemLines, problemReport } from "lib/fileProblems";
import { pathInside } from "lib/projectFolders";
import previewProblems from "preview/problems";
import { isSecretPath, secretRefusal } from "./secrets";
import { resolvePath } from "./workspace";

/** @type {import("./tools").AgentTool} */
export default {
	name: "get_problems",
	description:
		"Errors and warnings of the editor's language servers. With path it opens that file and checks its current text; JavaScript, TypeScript, HTML, CSS and JSON always work, other languages when the user installed their server. Without path it lists what is known about the open files and the running preview. A quick check after you changed code.",
	risk: "read",
	parameters: {
		type: "object",
		properties: {
			path: {
				type: "string",
				description: "File to check, relative to the workspace root",
			},
		},
	},
	title: (args) => `Check ${args.path || "for problems"}`,
	run,
};

async function run(args, { workspace, signal, privateFiles }) {
	if (!args.path) return known(workspace, privateFiles);
	const { url, relative } = resolvePath(workspace, args.path);
	if (privateFiles && isSecretPath(relative)) {
		throw new Error(secretRefusal(relative));
	}
	if (!(await fsOperation(url).exists())) {
		throw new Error(`${relative} does not exist`);
	}
	return checkFile(url, relative, signal);
}

function known(workspace, privateFiles) {
	const isHidden = (path) => privateFiles && isSecretPath(path);
	const lines = [];
	for (const file of editorManager.files) {
		const isHere = file.uri?.startsWith(`${workspace.url}/`);
		if (file.type !== "editor" || !isHere) continue;
		const path = pathInside(workspace.url, file.uri);
		if (isHidden(path)) continue;
		lines.push(...problemLines(file, path));
	}
	for (const { root, path, line, column, message } of previewProblems.list) {
		if (root.replace(/\/+$/, "") !== workspace.url || isHidden(path)) continue;
		const place = line ? `${path}:${line}:${column}` : path;
		lines.push(`${place} error in the preview: ${message}`);
	}
	return problemReport(
		lines,
		lines.length
			? ""
			: "None known in the open files. To be sure about a file, pass its path.",
	);
}
