// Typing into Kite's terminal panel and reading what a command wrote.
module.exports = { type, content };

/** Types a command into the terminal panel and presses Enter. */
async function type({ js }, command) {
	const typed = await js(
		"return await acode.require('terminal').run(data)",
		command,
	);
	if (!typed) throw new Error(`the terminal did not take: ${command}`);
}

/** The lines of a file on the phone, once its last line is "end". */
async function content({ until, sh }, file, ms = 40000) {
	const lines = () =>
		sh(`cat ${file} 2>/dev/null || true`)
			.split("\n")
			.map((line) => line.trim());
	await until(() => lines().at(-1) === "end", ms);
	return lines().slice(0, -1);
}
