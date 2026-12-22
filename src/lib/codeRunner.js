import { toTerminalPath } from "agent/workspace";
import terminalPanel from "components/terminalPanel";
import toast from "components/toast";
import ensureAllFilesAccess from "lib/storageAccess";
import Url from "utils/Url";

/** Each run builds into its own file, so two runs never overwrite each other. */
const BUILD = '"$KITE_OUT"';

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
	ts: { pkg: "nodejs npm", bin: "npx", cmd: (f) => `npx tsx ${f}` },
	js: { pkg: "nodejs", bin: "node", cmd: (f) => `node ${f}` },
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

/**
 * True when the file runs in the terminal panel rather than the preview.
 * Plain .js can be either, so it asks (see chooseJsTarget).
 */
export function runsInTerminal(filename = "") {
	const ext = extension(filename);
	return ext !== "js" && !!RUNNERS[ext];
}

/**
 * Asks whether a .js file is a Node program or a browser script. The last
 * answer is offered first next time.
 * @returns {Promise<"node"|"browser"|undefined>} undefined when it was closed
 */
export async function chooseJsTarget() {
	const { default: select } = await import("dialogs/select");
	const last = localStorage.getItem("kite.run.js") || "browser";
	const choice = await select(
		"Run JavaScript",
		[
			{
				value: "node",
				text: "Node.js in the terminal",
				subText: "For scripts and servers",
				icon: "terminal",
			},
			{
				value: "browser",
				text: "Browser preview",
				subText: "For pages that use the DOM",
				icon: "public",
			},
		],
		{ default: last },
	);
	if (choice) localStorage.setItem("kite.run.js", choice);
	return choice;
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
	// Downloads only after the user says yes in the terminal.
	const install = `command -v ${runner.bin} >/dev/null 2>&1 || { printf '%s is not installed. Download the Alpine package "${runner.pkg}" now? [y/N] ' ${quote(runner.bin)}; read -r answer; case "$answer" in y|Y|yes) apk add ${runner.pkg} || exit;; *) echo "Not installed. Nothing was run."; exit 1;; esac; }`;
	const command = `clear; (${install}; KITE_OUT=/tmp/kite-run-$(date +%s)-$$-$RANDOM; cd ${dir} && ${runner.cmd(name)}; status=$?; rm -f "$KITE_OUT" "$KITE_OUT.jar"; exit $status)`;
	await terminalPanel.run(command);
	return true;
}

function extension(filename = "") {
	return Url.extname(filename).slice(1).toLowerCase();
}

function quote(value) {
	return `'${String(value).replace(/'/g, "'\\''")}'`;
}
