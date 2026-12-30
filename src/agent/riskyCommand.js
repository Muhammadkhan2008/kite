/** What may stand before a program: sudo -n, -u root, env, A=1, then … */
const BEFORE = String.raw`(?:(?:sudo|doas|env|exec|then|else|do|nohup|setsid|time|command|xargs)\s+|-[ugCpRTUhI]\s+[^\s-]\S*\s+|-[nPLs]\s+\d+\s+|-\S+\s+|\w+=\S*\s+)*`;
/** Where a command starts: the line, after ; & | ( ` or in sh -c "…". */
const START = String.raw`(?:^|[;&|(\`{!\n]|\s-\w*c\s+["']|\s-exec(?:dir)?\s|\bsudo\s)\s*${BEFORE}(?:\S*/)?`;
/** The rest of one command. */
const ARGS = String.raw`(?:[^;&|\n'"]|'[^']*'|"[^"]*")*`;
const SSH = String.raw`['"]?(?:22\b(?!\.)|(?:[Oo]pen)?(?:ssh|SSH)d?\b)`;
const DISK = "/dev/(?:[shv]d|xvd|nvme|mmcblk|block|disk|mapper|dm-|loop)";
const LOGIN_FILES = String.raw`(?:/etc/(?:ssh|sudoers|passwd|shadow|pam|netplan|network)\b|\.ssh/authorized_keys)`;

const PROGRAMS =
	"This stops whatever matches, also programs of other projects.";
const LOCK_OUT =
	"This can lock you out of the machine, or let someone else in.";
const ERASE = "This can erase storage.";
const DATA = "This deletes data for good.";

const RULES = [
	[
		String.raw`${START}(?:pkill|killall)\b`,
		"This stops every program with that name, also servers of other projects.",
	],
	[
		String.raw`${START}kill\s+(?:-\S+\s+)*-1\b`,
		"This stops every program Kite is running.",
	],
	[
		String.raw`\bkill\b[^;&|\n]*(?:\$\(|\`)\s*(?:pgrep|pidof|lsof|ps|ss|fuser)\b`,
		PROGRAMS,
	],
	[
		String.raw`\|\s*xargs\b[^;&|\n]*\bkill\b|\bfuser\s+(?:-\S+\s+)*-\w*k`,
		PROGRAMS,
	],
	[
		String.raw`\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*(?:push\b[^;&|\n]*\s(?:--force\b|-\w*f\b|--force-with-lease\b|\+\S+)|reset\b[^;&|\n]*\s--hard\b|clean\b[^;&|\n]*\s-\w*f)`,
		"This can discard work for good.",
	],
	[
		String.raw`\b(?:curl|wget)\b[^;&\n]*\|\s*(?:sudo\s+(?:-\S+\s+)*)?(?:bash|zsh|dash|ash|sh)\b`,
		"This runs a script straight from the internet.",
	],
	[
		String.raw`${START}(?:shutdown|poweroff|reboot|halt|(?:tel)?init\s+[06])(?=$|[\s;&|)'"])|\bsystemctl\s+(?:-\S+\s+)*(?:poweroff|reboot|halt|kexec|suspend|hibernate|rescue|emergency)\b`,
		"This turns the machine off or restarts it, with everything that runs there.",
	],
	[
		String.raw`\bufw\s+(?:-\S+\s+)*(?:enable|reset|default\s+(?:deny|reject)|delete\s+\d+\s*(?:$|[;&|\n])|(?:deny|reject|delete)\b${ARGS}\s${SSH})`,
		LOCK_OUT,
	],
	[
		String.raw`\bip6?tables(?:-restore\b|\b${ARGS}\s(?:-F\b|--flush\b|-P\s+INPUT\s+DROP|-[AI]\s+INPUT\b${ARGS}\s(?:DROP|REJECT)))|\bnft\s+(?:flush|delete|-f)\b|\bfirewall-cmd\b${ARGS}--(?:panic-on|remove-service=ssh|set-default-zone=(?:drop|block))`,
		LOCK_OUT,
	],
	[
		String.raw`\bsystemctl\s+(?:-\S+\s+)*(?:stop|disable|mask|restart|kill)\b${ARGS}\s['"]?(?:sshd?|networking|NetworkManager|systemd-networkd)\b|\bservice\s+(?:sshd?|networking)\s+(?:stop|restart)\b|\bip\s+link\s+set\b${ARGS}\sdown\b|${START}(?:ifdown\b|ifconfig\s+\S+\s+down\b)`,
		LOCK_OUT,
	],
	[
		String.raw`(?:>|\btee\b|\bsed\s+(?:-\S+\s+)*(?:-\w*i|--in-place)|${START}(?:rm|mv|cp|ln|install|truncate|chmod|chown)\b)${ARGS}${LOGIN_FILES}`,
		LOCK_OUT,
	],
	[
		String.raw`${START}(?:passwd|chpasswd|userdel|deluser|visudo|usermod(?!\s+-aG\b))\b|\bapt(?:-get)?\b${ARGS}\s(?:remove|purge)\b${ARGS}\s['"]?(?:openssh-server|sudo)\b`,
		LOCK_OUT,
	],
	[
		String.raw`${START}(?:mkfs\S*|shred|wipefs|blkdiscard|[lvp]vremove|(?:[cs]?fdisk|sgdisk|parted)\s+(?!-l\b)|cryptsetup\s+luksFormat)|\bdd\b${ARGS}\bof=/dev/|(?:>|\btee\b)${ARGS}${DISK}`,
		ERASE,
	],
	[
		String.raw`\bdocker\)?\s+(?:volume\s+(?:rm|prune)|system\s+prune\b${ARGS}\s--volumes)\b|\bcompose\b${ARGS}\sdown\b${ARGS}\s(?:-v|--volumes)\b`,
		DATA,
	],
	[
		String.raw`${START}(?:dropdb|(?:psql|mysql|mariadb|sqlite3)\b[\s\S]*?\b(?:drop\s+(?:table|database|schema)|truncate)|redis-cli\b[\s\S]*?\bflush(?:all|db)|mongosh\b[\s\S]*?\bdropDatabase)\b|\bprisma\s+(?:migrate\s+reset|db\s+push\b${ARGS}--force-reset)|\bartisan['"]?\s+['"]?migrate:(?:fresh|reset)|\bdb:(?:drop|reset)\b`,
		DATA,
		"i",
	],
].map(([pattern, reason, flags]) => [new RegExp(pattern, flags), reason]);

const SYSTEM_FOLDER =
	/^(?:\/|~|\$\{?HOME\}?|\/(?:bin|boot|etc|home|lib\w*|opt|root|sbin|usr|var)\/?)$/;

/**
 * Why a command needs a fresh yes from the user every time, in every
 * permission mode, or "" when the usual rules are enough. It is a seat belt
 * for an agent that means well, not a sandbox: a hidden command can pass.
 * @param {string} command
 * @param {string|null} [cwd] the project's folder where the command runs
 * @returns {string}
 */
export default function riskyCommand(command, cwd = null) {
	const text = String(command || "");
	for (const [pattern, reason] of RULES) {
		if (pattern.test(text)) return reason;
	}
	if (deletesOutside(text, cwd)) {
		return "This deletes files outside the project.";
	}
	return callsOf("ch(?:own|mod)", text).some(
		(words) => isRecursive(words) && words.some((it) => SYSTEM_FOLDER.test(it)),
	)
		? "This changes who may use the files of the whole system."
		: "";
}

/** `rm -r` or `find … -delete` with a target that is not in the project. */
function deletesOutside(text, cwd) {
	const removes = callsOf("rm", text).filter(isRecursive);
	const finds = callsOf("find", text)
		.filter((words) =>
			/\s-(?:delete|exec(?:dir)?\s+\S*rm)\b/.test(words.join(" ")),
		)
		.map((words) =>
			words.slice(
				0,
				words.findIndex((it) => /^[-(!\\]/.test(it)),
			),
		);
	return [...removes, ...finds].some((words) =>
		words.some((word) => isOutside(word, cwd)),
	);
}

/** The words after each call of a program, without quotes. */
function callsOf(program, text) {
	const calls = text.matchAll(
		new RegExp(`${START}${program}\\s+([^;&|\\n)]*)`, "g"),
	);
	return [...calls].map(([, args]) =>
		(args.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((it) =>
			it.replace(/["']/g, ""),
		),
	);
}

function isRecursive(words) {
	return words.some((word) => /^(-\w*[rR]\w*|--recursive)$/.test(word));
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
