import { spawn } from "node:child_process";
import { vi } from "vitest";

/**
 * The native SSH calls with this computer as the server: each command gets
 * its own session, as sshd does it.
 */
export default function fakeSsh(env = {}) {
	const running = new Map();
	const sftp = {
		refuses: null,
		commands: [],
		runUsingProfile: vi.fn((_id, command, onEvent, onFail) => {
			if (sftp.refuses) return onFail(sftp.refuses);
			sftp.commands.push(command);
			const sessionId = crypto.randomUUID();
			const child = spawn("sh", ["-c", command], {
				detached: true,
				env: { ...process.env, ...env },
			});
			running.set(sessionId, { child, onEvent });
			const send = (data) => {
				if (!running.has(sessionId)) return;
				onEvent({ type: "data", data: data.toString("base64") });
			};
			child.stdout.on("data", send);
			child.stderr.on("data", send);
			child.on("close", () => {
				if (running.delete(sessionId)) onEvent({ type: "exit" });
			});
			setTimeout(() => {
				if (running.has(sessionId)) onEvent({ type: "ready", sessionId });
			}, 5);
		}),
		stopRun: vi.fn((id, onSuccess) => {
			const run = running.get(id);
			running.delete(id);
			run?.child.stdout.destroy();
			run?.child.stderr.destroy();
			run?.onEvent({ type: "exit" });
			onSuccess();
		}),
		/** The network goes away. */
		cut() {
			for (const [id, { onEvent }] of running) {
				running.delete(id);
				onEvent({ type: "error", message: "timed out" });
			}
		},
		get running() {
			return running.size;
		},
	};
	return sftp;
}
