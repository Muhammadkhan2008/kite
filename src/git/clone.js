import { ensurePackages } from "devTools/scripts";
import * as alpine from "lib/alpine";
import { gitError } from "./repo";
import { git } from "./shell";

/** Kite's own folder: links and npm work there, unlike in shared storage. */
const HOME = "/public";
const PART = ".kite-clone-";
const STEPS = {
	Receiving: "Downloading",
	Resolving: "Unpacking",
	Updating: "Writing files",
};
const PROGRESS =
	/(Receiving|Resolving|Updating) \w+: +(\d+)% \([^)]*\)(?:, ([\d.]+ \wi?B|[\d.]+ bytes))?/;
const MAX_TEXT = 8000;

/** `name`, or with a number when Kite's folder has something like that. */
export async function freeName(name) {
	const { output } = await alpine.capture(
		`cd ${HOME} && n=${alpine.quote(name)} && i=2
while [ -e "$n" ]; do n=${alpine.quote(name)}-$i; i=$((i + 1)); done
printf %s "$n"`,
	);
	return output.trim() || name;
}

/**
 * Copies a repository into Kite's folder, under a name that is free. Its
 * folder is there only when everything arrived.
 * @param {string} address from addressOf()
 * @param {string} name
 * @param {{onProgress: (text: string) => void, signal: AbortSignal}} options
 * @returns {Promise<string|null>} its path in the terminal, null when stopped
 */
export default async function clone(address, name, { onProgress, signal }) {
	const part = `${HOME}/${PART}${Date.now()}`;
	const target = `${HOME}/${name}`;
	const from = `${part}/${name}`;
	let text = "";
	const { id, done } = await alpine.start(
		[
			// What is left of one that ended together with Kite.
			`rm -rf ${HOME}/${PART}*`,
			`mkdir ${alpine.quote(part)} || exit 1`,
			`{ ${ensurePackages([
				{ bin: "git", pkg: "git" },
				{ bin: "ssh", pkg: "openssh-client" },
			])}; } || exit 1`,
			"export GIT_TERMINAL_PROMPT=0 LC_ALL=C.UTF-8",
			// A server that is new here is trusted once, like a "yes" in a terminal.
			"export GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new'",
			`${git("clone", "--progress", "--", address, from)} && mv -T ${alpine.quote(from)} ${alpine.quote(target)}`,
			"code=$?",
			`rm -rf ${alpine.quote(part)}`,
			"exit $code",
		].join("\n"),
		(line) => {
			const [, step, percent, size] = PROGRESS.exec(line) || [];
			if (step) {
				onProgress(`${STEPS[step]} ${percent}%${size ? `, ${size}` : ""}`);
			} else {
				text = `${text}${line}`.slice(-MAX_TEXT);
			}
		},
	);
	const code = await Promise.race([done, stopped(id, signal)]);
	if (signal.aborted) {
		await alpine.capture(`rm -rf ${alpine.quote(part)}`);
		return null;
	}
	if (code) throw gitError({ code, err: reasonIn(text), out: "" });
	return target;
}

/** The newest repositories of the user, when they signed in to GitHub. */
export async function ownRepos() {
	const { code, output } = await alpine.capture(
		"command -v gh >/dev/null && timeout 15 gh repo list --limit 100 --json nameWithOwner,description,visibility 2>/dev/null",
	);
	return code ? [] : JSON.parse(output);
}

function stopped(id, signal) {
	return new Promise((resolve) => {
		const stop = () => alpine.stop(id).then(resolve);
		if (signal.aborted) stop();
		else signal.addEventListener("abort", stop, { once: true });
	});
}

/** The lines that say why, without the steps before them. */
function reasonIn(text) {
	const lines = text.split("\n").filter((line) => line.trim());
	const reasons = lines.filter((line) =>
		/^(fatal|error|ERROR|ssh)\b/.test(line),
	);
	return (reasons.length ? reasons : lines.slice(-3)).join("\n");
}
