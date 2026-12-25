// Starts StudyBoard with the file a user double-clicks, saves a task, starts
// it again and looks for the task.
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const isWindows = process.platform === "win32";
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "study board "));
const ROOT = path.join(__dirname, "studyboard");
const API = "http://127.0.0.1:4123/api/tasks";

main().catch((error) => {
	console.error(error);
	process.exit(1);
});

async function main() {
	let stop = await start();
	const answer = await fetch(API, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ title: "پڑھائی on this PC" }),
	});
	if (answer.status !== 201) throw new Error(`${answer.status}`);
	await stop();
	stop = await start();
	const tasks = await (await fetch(API)).json();
	await stop();
	if (!tasks.some(({ title }) => title === "پڑھائی on this PC")) {
		throw new Error("The task is gone after a restart");
	}
	console.log(`Works on ${process.platform}: ${tasks.length} tasks kept`);
	process.exit(0);
}

/** @returns {Promise<() => Promise<void>>} stops it again */
async function start() {
	const env = { ...process.env, PORT: "4123", DATA_DIR };
	const child = isWindows
		? spawn("cmd.exe", ["/c", "start.bat"], { cwd: ROOT, env })
		: spawn("sh", ["start.sh"], { cwd: ROOT, env });
	child.stdout.pipe(process.stdout);
	child.stderr.pipe(process.stderr);
	for (let i = 0; i < 100; i++) {
		if (await answers()) return () => stop(child);
		await pause();
	}
	throw new Error("It did not start in 10 seconds");
}

async function stop(child) {
	// The browser the app opened belongs to it too, and Windows may refuse to
	// end that one. What counts is that the app is gone.
	if (isWindows) spawnSync("taskkill", ["/pid", `${child.pid}`, "/t", "/f"]);
	else child.kill();
	for (let i = 0; i < 50; i++) {
		if (!(await answers())) return;
		await pause();
	}
	throw new Error("It still runs 5 seconds after it was stopped");
}

function answers() {
	return fetch(API).then(
		() => true,
		() => false,
	);
}

function pause() {
	return new Promise((resolve) => setTimeout(resolve, 100));
}
// not committed: 1798223210
