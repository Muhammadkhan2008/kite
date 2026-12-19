import { toTerminalPath } from "agent/workspace";
import terminalPanel from "components/terminalPanel";
import toast from "components/toast";
import ensureAllFilesAccess from "lib/storageAccess";
import Url from "utils/Url";

const BUILD = "/tmp/kite-run";

/**
 * How each language runs in the Alpine terminal: the Alpine package that
 * provides it, the program to look for, and the command for a file path.
 * @type {Record<string, {pkg: string, bin: string, cmd: (file: string) => string}>}
 */
const RUNNERS = {
	py: { pkg: "python3", bin: "python3", cmd: (f) => `python3 ${f}` },
	sh: { pkg: "bash", bin: "bash", cmd: (f) => `bash ${f}` },
	bash: { pkg: "bash", bin: "bash", cmd: (f) => `bash ${f}` },
	mjs: { pkg: "nodejs", bin: "node", cmd: (f) => `node ${f}` },
	cjs: { pkg: "nodejs", bin: "node", cmd: (f) => `node ${f}` },
	ts: { pkg: "nodejs npm", bin: "npx", cmd: (f) => `npx -y tsx ${f}` },
	c: {
		pkg: "build-base",
		bin: "gcc",
		cmd: (f) => `gcc ${f} -o ${BUILD} -lm && ${BUILD}`,
	},
	cpp: {
		pkg: "build-base",
		bin: "g++",
		cmd: (f) => `g++ ${f} -o ${BUILD} && ${BUILD}`,
	},
	go: { pkg: "go", bin: "go", cmd: (f) => `go run ${f}` },
	rs: {
		pkg: "rust",
		bin: "rustc",
		cmd: (f) => `rustc ${f} -o ${BUILD} && ${BUILD}`,
	},
	java: { pkg: "openjdk17", bin: "java", cmd: (f) => `java ${f}` },
	kt: {
		pkg: "kotlin",
		bin: "kotlinc",
		cmd: (f) =>
			`kotlinc ${f} -include-runtime -d ${BUILD}.jar && java -jar ${BUILD}.jar`,
	},
	rb: { pkg: "ruby", bin: "ruby", cmd: (f) => `ruby ${f}` },
	php: { pkg: "php83", bin: "php83", cmd: (f) => `php83 ${f}` },
	lua: { pkg: "lua5.4", bin: "lua5.4", cmd: (f) => `lua5.4 ${f}` },
	pl: { pkg: "perl", bin: "perl", cmd: (f) => `perl ${f}` },
	r: { pkg: "R", bin: "Rscript", cmd: (f) => `Rscript ${f}` },
	dart: { pkg: "dart", bin: "dart", cmd: (f) => `dart run ${f}` },
};
RUNNERS.cc = RUNNERS.cpp;
RUNNERS.cxx = RUNNERS.cpp;

/** True when the file runs in the terminal panel rather than the preview. */
export function runsInTerminal(filename = "") {
	return !!RUNNERS[extension(filename)];
}

/**
 * Saves the file and runs it in the bottom terminal panel, installing the
 * language with apk first when it is missing.
 * @param {import("lib/editorFile").default} file
 */
export default async function runFileInTerminal(file) {
	const runner = RUNNERS[extension(file?.filename)];
	if (!runner) return false;
	if (!file.uri) {
		toast("Save the file first, then it can run");
		await file.save();
		if (!file.uri) return true;
	}
	const path = toTerminalPath(file.uri);
	if (!path) {
		toast(
			"This file is not on the phone storage, so the terminal cannot run it",
		);
		return true;
	}
	if (file.isUnsaved) await file.save();
	if (/^\/(sdcard|storage)\//.test(path)) await ensureAllFilesAccess();
	const slash = path.lastIndexOf("/");
	const dir = quote(path.slice(0, slash) || "/");
	const name = quote(path.slice(slash + 1));
	const install = `command -v ${runner.bin} >/dev/null 2>&1 || { echo "Installing ${runner.pkg}…"; apk add ${runner.pkg} >/dev/null || exit; }`;
	const command = `clear; ${install}; cd ${dir} && ${runner.cmd(name)}`;
	await terminalPanel.run(command);
	return true;
}

function extension(filename = "") {
	return Url.extname(filename).slice(1).toLowerCase();
}

function quote(value) {
	return `'${String(value).replace(/'/g, "'\\''")}'`;
}
