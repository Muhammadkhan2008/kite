import { spawnSync } from "node:child_process";

/**
 * Passes output on like Android's process runner does: one line at a time,
 * without the line break.
 * @param {(type: string, line: string) => void} onEvent
 */
export function emitLines(onEvent, type, text) {
	const lines = text.split(/\r\n|\r|\n/);
	if (lines.at(-1) === "") lines.pop();
	for (const line of lines) onEvent(type, line);
}

/** Runs what Kite sends to Alpine in this computer's shell. */
export function phoneExecutor() {
	return {
		BackgroundExecutor: {
			async start(command, onEvent) {
				setTimeout(() => {
					const { stdout, stderr, status } = spawnSync("sh", ["-c", command], {
						encoding: "utf8",
						maxBuffer: 64 << 20,
					});
					emitLines(onEvent, "stdout", stdout);
					emitLines(onEvent, "stderr", stderr);
					onEvent("exit", String(status));
				});
				return "p1";
			},
			stop: async () => {},
		},
	};
}
