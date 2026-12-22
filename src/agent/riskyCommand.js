/** Where a command starts: the line, after ; & | ( ` or in sh -c "…". */
const START = String.raw`(?:^|[;&|(\`\n]|\s-\w*c\s+["']|\b(?:sudo|exec|then|do|nohup|xargs(?:\s+-\S+)*)\s)\s*`;

const RULES = [
	[
		new RegExp(`${START}(?:\\S*/)?(?:pkill|killall)\\b`),
		"This stops every program with that name, also servers of other projects.",
	],
	[
		new RegExp(`${START}kill\\s+(?:-\\S+\\s+)*-1\\b`),
		"This stops every program Kite is running.",
	],
	[
		/\bkill\b[^;&|\n]*(?:\$\(|`)\s*(?:pgrep|pidof|lsof|ps|ss|fuser)\b/,
		"This stops whatever matches, also programs of other projects.",
	],
	[
		/\|\s*xargs\b[^;&|\n]*\bkill\b|\bfuser\s+(?:-\S+\s+)*-\w*k/,
		"This stops whatever matches, also programs of other projects.",
	],
	[
		/\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*(?:push\b[^;&|\n]*\s(?:--force\b|-\w*f\b|--force-with-lease\b|\+\S+)|reset\b[^;&|\n]*\s--hard\b|clean\b[^;&|\n]*\s-\w*f)/,
		"This can discard work for good.",
	],
	[
		/\b(?:curl|wget)\b[^;&\n]*\|\s*(?:sudo\s+)?(?:bash|zsh|dash|ash|sh)\b/,
		"This runs a script straight from the internet.",
	],
	[
		new RegExp(`${START}(?:mkfs\\S*|shred)\\b|\\bdd\\b[^;&|\\n]*\\bof=/dev/`),
		"This can erase storage.",
	],
];

/**
 * Why a command needs a fresh yes from the user every time, in every
 * permission mode, or "" when the usual rules are enough. It is a seat belt
 * for an agent that means well, not a sandbox: a hidden command can pass.
 * @param {string} command
 * @param {string|null} [cwd] the project's folder in the terminal
 * @returns {string}
 */
export default function riskyCommand(command, cwd = null) {
	const text = String(command || "");
	for (const [pattern, reason] of RULES) {
		if (pattern.test(text)) return reason;
	}
	return deletesOutside(text, cwd)
		? "This deletes files outside the project."
		: "";
}

/** `rm -r` with a target that is not inside the project folder. */
function deletesOutside(text, cwd) {
	const calls = text.matchAll(new RegExp(`${START}rm\\s+([^;&|\\n)]*)`, "g"));
	for (const [, args] of calls) {
		const words = args.match(/"[^"]*"|'[^']*'|\S+/g) || [];
		if (!words.some((word) => /^(-\w*[rR]\w*|--recursive)$/.test(word))) {
			continue;
		}
		if (words.some((word) => isOutside(word.replace(/["']/g, ""), cwd))) {
			return true;
		}
	}
	return false;
}

function isOutside(target, cwd) {
	if (target.startsWith("-")) return false;
	if (/^(~|\$\{?HOME\b)/.test(target)) return true;
	const root = cwd ? cwd.replace(/\/+$/, "") : null;
	if (target.startsWith("/")) {
		if (/(^|\/)\.\.(\/|$)/.test(target)) return true;
		return (
			!(root && target.startsWith(`${root}/`)) && !/^\/tmp\/./.test(target)
		);
	}
	let depth = 0;
	for (const part of target.split("/")) {
		if (part === "..") depth--;
		else if (part && part !== ".") depth++;
		if (depth < 0) return true;
	}
	return false;
}
