import { readText } from "./fileText";
import placeOf from "./placeOf";
import pathsOf from "./readPaths";
import { secretRefusal } from "./secrets";

const MAX_READ = 80000;

/** @type {import("./tools").AgentTool} */
export default {
	name: "read_file",
	description:
		"Read text files, with line numbers. Need more than one? Name the others in more_paths and get all of them with this one call. Use start_line/end_line for a part of one big file.",
	risk: "read",
	parameters: {
		type: "object",
		properties: {
			path: {
				type: "string",
				description: "File path relative to the workspace root",
			},
			more_paths: {
				type: "array",
				items: { type: "string" },
				description: "Paths of other files to read in the same call",
			},
			start_line: {
				type: "number",
				description: "First line of path to return (1-based)",
			},
			end_line: { type: "number", description: "Last line of path to return" },
		},
		required: ["path"],
	},
	title: (args) => `Read ${pathsOf(args).join(", ")}`,
	run,
};

async function run(args, context) {
	const paths = pathsOf(args);
	if (paths.length < 2) return read(paths[0], args, context);
	const parts = [];
	let room = MAX_READ;
	let failed = 0;
	for (const path of paths) {
		const part = path === args.path ? args : {};
		const text = await read(path, part, context, room).catch((error) => {
			failed++;
			return `${path}: ${error.message}`;
		});
		room = Math.max(0, room - text.length);
		parts.push(text);
	}
	if (failed === paths.length) throw new Error(parts.join("\n"));
	return parts.join("\n\n");
}

async function read(path, lines, { workspace, privateFiles }, room = MAX_READ) {
	const { url, relative, isSecret } = await placeOf(workspace, path);
	if (privateFiles && isSecret) throw new Error(secretRefusal(relative));
	const text = await readText(url);
	if (text.slice(0, 8000).includes("\0")) {
		throw new Error(`${relative} is not a text file, so it cannot be read.`);
	}
	const all = text.split("\n");
	const start = lineOf(lines.start_line ?? 1, 1, all.length);
	const end = lineOf(lines.end_line ?? all.length, start, all.length);
	let body = all
		.slice(start - 1, end)
		.map((line, index) => `${start + index}\t${line}`)
		.join("\n");
	if (body.length > room) {
		body = `${body.slice(0, room)}\n… (truncated, read a smaller line range)`;
	}
	return `${relative} (${all.length} lines)\n${body}`;
}

function lineOf(value, min, max) {
	const number = Number(value);
	return Number.isFinite(number)
		? Math.min(Math.max(Math.trunc(number), min), max)
		: min;
}
