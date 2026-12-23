// Checks the signed release on a device, from the outside: a release build has
// no DevTools, so this looks at the screen and asks Android.
//   node tests/device/upgrade.cjs <new.apk> <old.apk> <output folder>
// It installs the old release, leaves work in it, updates it with the new one
// and then installs the new one on its own. It clears Kite's data.
const fs = require("node:fs");
const path = require("node:path");
const { APP, adb, sh, sleep, screenshot } = require("./device.cjs");

const [next, old, out = "release-evidence"] = process.argv.slice(2);
const NOTE = "/sdcard/Kite-check/upgrade-note.txt";
const results = [];
let shots = 0;

main().catch((error) => {
	console.error(error);
	process.exit(1);
});

async function main() {
	fs.mkdirSync(out, { recursive: true });
	uninstall();
	await writeNote();
	adb(["logcat", "-c"]);

	await check("UP-1", "The previous release starts", async () => {
		install(old);
		await start(
			`-a android.intent.action.VIEW -t text/plain -d file://${NOTE}`,
		);
		await answerQuestion();
		const screen = await waitFor("upgrade-note");
		return { version: version(), screen: screen.slice(0, 200), shot: shot() };
	});
	await check("UP-2", "The new release installs over it", async () => {
		const before = version();
		sh("input keyevent 3");
		await sleep(3000);
		adb(["install", "-r", next], { timeout: 170000 });
		const after = version();
		if (before.code >= after.code) throw new Error(JSON.stringify(after));
		return { before, after };
	});
	await check("UP-3", "Its open file is still there after it", async () => {
		await start("");
		const screen = await waitFor("upgrade-note");
		return { screen: screen.slice(0, 300), shot: shot() };
	});
	await check("REL-1", "The new release starts on a clean device", async () => {
		uninstall();
		install(next);
		await start("");
		const screen = await waitFor("Kite");
		const picture = shot();
		return { version: version(), screen: screen.slice(0, 300), shot: picture };
	});
	await check("REL-2", "It is a release build", async () => {
		const flags = sh(`dumpsys package ${APP} | grep -m1 flags=`);
		let asApp = "";
		try {
			asApp = sh(`run-as ${APP} id 2>&1 || true`);
		} catch (error) {
			asApp = String(error.message);
		}
		const sockets = sh("cat /proc/net/unix | grep webview_devtools || true");
		if (/DEBUGGABLE/.test(flags) || /uid=/.test(asApp) || sockets)
			throw new Error(JSON.stringify({ flags, asApp, sockets }));
		return { flags, asApp, devTools: "none" };
	});
	finish();
}

async function check(id, title, run) {
	console.log(`\n▶ ${id} ${title}`);
	const result = { id, title, status: "PASS" };
	try {
		result.evidence = await run();
	} catch (error) {
		result.status = "FAIL";
		result.evidence = String(error.stack || error).slice(0, 1200);
		result.shot = shot();
	}
	console.log(result.status, JSON.stringify(result.evidence));
	results.push(result);
}

function finish() {
	const log = adb(["logcat", "-d", "-v", "time"], { timeout: 60000 });
	const crashes = log
		.split("\n")
		.filter((line) => /FATAL EXCEPTION|ANR in com\.kite/.test(line));
	const facts = {
		android: sh("getprop ro.build.version.release"),
		api: sh("getprop ro.build.version.sdk"),
		device: sh("getprop ro.product.model"),
		bytes: fs.statSync(next).size,
		crashes,
	};
	fs.writeFileSync(
		path.join(out, "results.json"),
		JSON.stringify({ facts, results }, null, "\t"),
	);
	const failed = results.filter((it) => it.status !== "PASS");
	console.log(
		`\n${results.length - failed.length} of ${results.length}`,
		facts,
	);
	process.exit(failed.length || crashes.length ? 1 : 0);
}

/** The storage of a phone that just started opens a little after its screen. */
async function writeNote() {
	for (let tries = 1; ; tries++) {
		try {
			sh(`mkdir -p /sdcard/Kite-check; echo "note from before" > ${NOTE}`);
			return;
		} catch (error) {
			if (tries === 30) throw error;
			await sleep(2000);
		}
	}
}

function uninstall() {
	try {
		adb(["uninstall", APP]);
	} catch {}
}

function install(apk) {
	adb(["install", "-g", apk], { timeout: 170000 });
	sh(`appops set ${APP} MANAGE_EXTERNAL_STORAGE allow || true`);
}

async function start(how) {
	sh(`am start -W ${how} -n ${APP}/com.foxdebug.acode.MainActivity`);
	await sleep(15000);
}

function version() {
	const text = sh(`dumpsys package ${APP} | grep -m2 version`);
	return {
		name: text.match(/versionName=(\S+)/)?.[1],
		code: Number(text.match(/versionCode=(\d+)/)?.[1]),
	};
}

/** Says no to the question about update checks of the first start. */
async function answerQuestion() {
	const cancel = screen(true).match(
		/text="cancel"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i,
	);
	if (!cancel) return;
	const [left, top, right, bottom] = cancel.slice(1).map(Number);
	sh(`input tap ${(left + right) / 2} ${(top + bottom) / 2}`);
	await sleep(1500);
}

/** All text on the screen, once `text` is part of it. */
async function waitFor(text) {
	for (let i = 0; i < 20; i++) {
		const all = screen();
		if (all.includes(text)) return all;
		await sleep(2000);
	}
	throw new Error(`"${text}" is not on the screen: ${screen().slice(0, 500)}`);
}

function screen(raw) {
	sh("uiautomator dump /sdcard/kite-screen.xml >/dev/null 2>&1 || true");
	const xml = sh("cat /sdcard/kite-screen.xml 2>/dev/null || true");
	if (raw) return xml;
	return [...xml.matchAll(/(?:text|content-desc)="([^"]+)"/g)]
		.map((it) => it[1])
		.join(" | ");
}

function shot() {
	const file = `release-${++shots}.png`;
	screenshot(path.join(out, file));
	return file;
}
