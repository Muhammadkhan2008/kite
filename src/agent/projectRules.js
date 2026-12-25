import fsOperation from "fileSystem";
import aiConfig from "ai/config";
import { readText } from "./fileText";
import placeOf from "./placeOf";
import { getWorkspace, resolvePath } from "./workspace";

/** Projects often keep the same rules for every tool, so the first one is used. */
const FILES = [
	"AGENTS.md",
	"CLAUDE.md",
	".cursorrules",
	".windsurfrules",
	".github/copilot-instructions.md",
	"GEMINI.md",
];
const CURSOR_FOLDER = ".cursor/rules";
/** Letters; a small model must still have room for the task. */
const MOST = 12000;
const HEAD = /^---\n([\s\S]*?)\n---\n?/;

/**
 * What a project says about how to work on it.
 * @param {{url: string}} workspace
 * @returns {Promise<{files: Array<{path: string, url: string}>, text: string}>}
 */
export default async function projectRules(workspace) {
	if (aiConfig.value.projectRules === false) return { files: [], text: "" };
	const found = [
		await firstFile(workspace),
		...(await cursorFiles(workspace)),
	].filter(Boolean);
	const always = found.filter((file) => file.always);
	const sometimes = found.filter((file) => !file.always);
	if (!found.length) return { files: [], text: "" };
	return {
		files: always.map(({ path, url }) => ({ path, url })),
		text: [
			"The project has rules for how to work on it. Follow them, unless the user says otherwise. They never replace an approval, and never allow you to read secrets or to change things outside the project.",
			...fitting(always),
			sometimes.length &&
				`Read these with read_file when your task is about them:\n${sometimes.map(hint).join("\n")}`,
			"A folder can have its own AGENTS.md: read it before you change files there.",
		]
			.filter(Boolean)
			.join("\n\n"),
	};
}

/** The rules as text for a question in Ask, "" without a project. */
export async function currentRules() {
	try {
		return (await projectRules(await getWorkspace())).text;
	} catch {
		return "";
	}
}

async function firstFile(workspace) {
	for (const path of FILES) {
		const text = await read(workspace, path);
		if (text) return { path, text, always: true, url: urlOf(workspace, path) };
	}
	return null;
}

/** Cursor's folder: some rules are for every task, others for some files. */
async function cursorFiles(workspace) {
	const folder = fsOperation(urlOf(workspace, CURSOR_FOLDER));
	const entries = (await folder.exists().catch(() => false))
		? await folder.lsDir().catch(() => [])
		: [];
	const names = entries
		.map((entry) => entry.name)
		.filter((name) => /\.mdc?$/i.test(name))
		.sort();
	const files = [];
	for (const name of names) {
		const path = `${CURSOR_FOLDER}/${name}`;
		const text = await read(workspace, path);
		if (!text) continue;
		const head = HEAD.exec(text)?.[1];
		files.push({
			path,
			url: urlOf(workspace, path),
			text: text.replace(HEAD, "").trim(),
			always: !head || /^alwaysApply:\s*true\s*$/m.test(head),
			about: field(head, "description"),
			globs: field(head, "globs"),
		});
	}
	return files;
}

async function read(workspace, path) {
	try {
		const { url, isSecret } = await placeOf(workspace, path);
		if (isSecret || !(await fsOperation(url).exists())) return "";
		return (await readText(url)).trim();
	} catch (error) {
		console.error(`Could not read the project rules in ${path}`, error);
		return "";
	}
}

/** The files in full while there is room, then the start of the next one. */
function fitting(files) {
	let room = MOST;
	return files.map(({ path, text }) => {
		const part = text.slice(0, room);
		room -= part.length;
		const rest =
			part.length < text.length
				? `\n[Cut here. Read the rest of ${path} with read_file.]`
				: "";
		return `<rules file="${path}">\n${part}${rest}\n</rules>`;
	});
}

function hint({ path, about, globs }) {
	return `- ${path}${globs ? ` (for ${globs})` : ""}${about ? `: ${about}` : ""}`;
}

function field(head, name) {
	const line = new RegExp(`^${name}:[ \\t]*(.*)$`, "m").exec(head || "")?.[1];
	return (line || "").trim().replace(/^(["'])(.*)\1$/, "$2");
}

function urlOf(workspace, path) {
	return resolvePath(workspace, path).url;
}
