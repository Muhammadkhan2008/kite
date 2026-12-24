const VALUE = `(?:'[^']*'|"[^"]*"|[^\\s;&]*)`;
const END = "\\s*(?:&&|;|\\n)\\s*";
/** Steps before the real command: into the folder, options and variables. */
const BEFORE = new RegExp(
	`^\\s*(?:#[^\\n]*\\n|cd\\s+${VALUE}${END}|set\\s+-\\S+${END}|export\\s+\\w+=${VALUE}${END})`,
);

/**
 * The part of a command that says what it does. The model starts nearly every
 * command with the way into the project's folder, so on a phone all of them
 * looked the same.
 * @param {string} command
 */
export default function commandTitle(command) {
	const whole = String(command ?? "").trim();
	let text = whole;
	while (BEFORE.test(text)) text = text.replace(BEFORE, "");
	return (text || whole).replace(/\s*\n\s*/g, " ; ").replace(/\s+/g, " ");
}
