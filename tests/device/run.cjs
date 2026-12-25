// Runs the checks on a connected emulator or phone and writes screenshots and
// results.json:  node tests/device/run.cjs <Kite.apk> <output folder>
// It clears Kite's data on that device. Needs a debug build.
const fs = require("node:fs");
const path = require("node:path");
const { closeAll, scene, started } = require("./app.cjs");
const device = require("./device.cjs");
const fakeProvider = require("./fakeProvider.cjs");

const [apk, out = "device-evidence"] = process.argv.slice(2);
const FILES = [
	"start",
	"files",
	"names",
	"terminal",
	"work",
	"keys",
	"tabs",
	"looks",
	"run",
	"agent",
	"outside",
	"pictures",
	"background",
	"chat",
	"assist",
	"extensions",
	"apk",
	"pages",
	"restart",
	"window",
	"trouble",
	"bars",
	"editor",
	"phone",
	"store",
	"random",
];
const only = (process.env.CHECKS || FILES.join()).split(",");

main().catch((error) => {
	console.error(error);
	process.exit(1);
});

async function main() {
	fs.mkdirSync(out, { recursive: true });
	device.adb(["logcat", "-G", "16M"]);
	const provider = fakeProvider(8791);
	await provider.start();
	const results = [];
	let shots = 0;
	const context = {
		...device,
		apk,
		out,
		provider,
		/** Folder of the test projects, for adb and for Kite. */
		dir: "/sdcard/Kite-check",
		uri: "file:///storage/emulated/0/Kite-check",
		facts: {},
		shot(name) {
			const file = `${String(++shots).padStart(2, "0")}-${name}.png`;
			device.screenshot(path.join(out, file));
			return file;
		},
	};
	for (const name of FILES) {
		if (name !== "start" && !only.includes(name)) continue;
		for (const check of require(`./checks/${name}.cjs`)) {
			results.push(await runCheck(check, context, out));
			save(results, context, out);
		}
	}
	provider.stop();
	device.disconnect();
	finish(results, context, out);
}

async function runCheck({ id, title, seconds = 90, run }, context, out) {
	const began = Date.now();
	const before = context.pageErrors.length;
	const result = { id, title };
	console.log(`\n▶ ${id} ${title}`);
	try {
		// Android made a new window between two checks: the report says so.
		if (id !== "START-1" && !device.isConnected()) {
			result.newWindow = true;
			await device.connect();
			await started(context.js);
		}
		const late = device.sleep(seconds * 1000).then(() => {
			throw new Error(`took longer than ${seconds} s`);
		});
		result.evidence = await Promise.race([run(context), late]);
		result.status = result.evidence?.skipped ? "SKIPPED" : "PASS";
	} catch (error) {
		result.status = "FAIL";
		result.evidence = String(error.stack || error).slice(0, 3000);
		try {
			device.screenshot(path.join(out, `fail-${id}.png`));
			result.scene = await scene(context.js);
			result.unanswered = await context.js(
				"Bridge.pendingCalls().map((it) => `${it.name} ${Date.now() - it.since} ms`)",
			);
			// What it left open must not make the next checks fail too.
			await closeAll(context.js);
		} catch {}
	}
	result.pageErrors = context.pageErrors.slice(before);
	result.seconds = Math.round((Date.now() - began) / 100) / 10;
	console.log(
		result.status,
		`${result.seconds}s`,
		JSON.stringify(result.evidence),
	);
	if (result.pageErrors.length) console.log("page errors:", result.pageErrors);
	return result;
}

function save(results, context, out) {
	const report = { facts: context.facts, results };
	fs.writeFileSync(
		path.join(out, "results.json"),
		JSON.stringify(report, null, "\t"),
	);
}

function finish(results, { facts }, out) {
	const log = device.adb(["logcat", "-d", "-v", "time"], { timeout: 60000 });
	const lines = log
		.split("\n")
		.filter((line) =>
			/FATAL|Fatal signal|ANR in|AndroidRuntime|Kite|kite|chromium|ActivityManager.*Reason|InputDispatcher/.test(
				line,
			),
		);
	fs.writeFileSync(path.join(out, "logcat.txt"), lines.slice(-6000).join("\n"));
	// Kite's own only: with a full disk, other apps on the emulator crash too.
	facts.crashes = lines.filter((line) =>
		/Process: com\.kite|ANR in com\.kite|Fatal signal.*com\.kite/.test(line),
	);
	facts.newWindows = lines.filter((line) =>
		/finishDrawing of relaunch.*com\.kite/.test(line),
	).length;
	facts.lostTaps = device.lostTaps;
	save(results, { facts }, out);
	const having = (status) => results.filter((it) => it.status === status);
	const failed = having("FAIL");
	console.log(
		`\n${having("PASS").length} of ${results.length} passed, ${having("SKIPPED").length} skipped`,
		facts,
	);
	for (const it of failed) console.log(`FAIL ${it.id} ${it.title}`);
	process.exit(failed.length || facts.crashes.length ? 1 : 0);
}
