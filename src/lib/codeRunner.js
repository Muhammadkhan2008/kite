import { toTerminalPath } from "agent/workspace";
import terminalPanel from "components/terminalPanel";
import toast from "components/toast";
import ensureAllFilesAccess from "lib/storageAccess";
import Url from "utils/Url";
import kotlinCompiler from "./kotlinCompiler";

/** Each run builds into its own file, so two runs never overwrite each other. */
const BUILD = '"$KITE_OUT"';

/**
 * @typedef {object} Runner
 * @property {string} bin the program to look for
 * @property {(file: string) => string} cmd
 * @property {string} [pkg] the Alpine package that has it
 * @property {{needs: string, install: string}} [setup] when no package has it
 */

/**
 * How each language runs in the Alpine terminal.
 * @type {Record<string, Runner>}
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
		setup: kotlinCompiler,
		bin: "kotlinc",
		cmd: (f) =>
			`kotlinc ${f} -include-runtime -d ${BUILD}.jar && java -jar ${BUILD}.jar`,
	},
	rb: { pkg: "ruby", bin: "ruby", cmd: (f) => `ruby ${f}` },
	php: { pkg: "php83", bin: "php83", cmd: (f) => `php83 ${f}` },
	lua: { pkg: "lua5.4", bin: "lua5.4", cmd: (f) => `lua5.4 ${f}` },
	pl: { pkg: "perl", bin: "perl", cmd: (f) => `perl ${f}` },
	r: { pkg: "R", bin: "Rscript", cmd: (f) => `Rscript ${f}` },
	// Dart publishes nothing for Alpine: it runs when the user has built it.
	dart: { bin: "dart", cmd: (f) => `dart run ${f}` },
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
	const command = `clear; (${ensureInstalled(runner)}; KITE_OUT=/tmp/kite-run-$(date +%s)-$$-$RANDOM; cd ${dir} && ${runner.cmd(name)}; status=$?; rm -f "$KITE_OUT" "$KITE_OUT.jar"; exit $status)`;
	await terminalPanel.run(command);
	return true;
}

/** Downloads only after the user says yes in the terminal. */
function ensureInstalled({ bin, pkg, setup }) {
	const missing = `command -v ${bin} >/dev/null 2>&1 ||`;
	if (!pkg && !setup) {
		return `${missing} { echo "${bin} is not installed, and Alpine Linux has no package for it. Nothing was run."; exit 1; }`;
	}
	const needs = setup?.needs || `the Alpine package "${pkg}"`;
	const install = setup?.install || `apk add ${pkg}`;
	return `${missing} { printf '%s is not installed. Download ${needs} now? [y/N] ' ${bin}; read -r answer; case "$answer" in y|Y|yes) { ${install}; } || exit;; *) echo "Not installed. Nothing was run."; exit 1;; esac; }`;
}

function extension(filename = "") {
	return Url.extname(filename).slice(1).toLowerCase();
}

function quote(value) {
	return `'${String(value).replace(/'/g, "'\\''")}'`;
}
