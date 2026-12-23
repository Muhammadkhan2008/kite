// Checks the signed release: the update from the last release, and on its own.
//   node tests/device/upgrade.cjs <new.apk> <old.apk> <output folder>
// It leaves work in the old release, updates it and looks for that work, then
// installs the new one on a clean phone. It clears Kite's data.
//
// Emulators of the kind "google_apis" open every app's page to DevTools, also
// of a release. There the work is checked inside the app. The kind with the
// Play Store is locked like a phone in a shop: it shows that the release opens
// nothing by itself, and is looked at from the outside.
const fs = require("node:fs");
const path = require("node:path");
const device = require("./device.cjs");
const fakeProvider = require("./fakeProvider.cjs");
const oldWork = require("./oldWork.cjs");
/** On Kite's first page only: "Kite" is under its icon in the launcher too. */
const HOME = "What should we build?";

const { APP, adb, sh, sleep, screenshot } = device;
const [next, old, out = "release-evidence"] = process.argv.slice(2);
const provider = fakeProvider(oldWork.PROVIDER_PORT);
const results = [];
let shots = 0;

main().catch((error) => {
	console.error(error);
	process.exit(1);
});

async function main() {
	fs.mkdirSync(out, { recursive: true });
	await provider.start();
	const isLocked = sh("getprop ro.debuggable") === "0";
	const inside = "this phone does not let anyone look into a release";
	// A slow emulator says "Launcher isn't responding" on top of Kite. Kite's
	// own crashes are found in the log.
	sh("settings put global hide_error_dialogs 1");
	adb(["logcat", "-G", "16M"]);
	uninstall();
	await storageOpen();
	adb(["logcat", "-c"]);

	await check("UP-1", "The previous release starts and gets work", async () => {
		const use = async () => {
			install(old);
			const pid = await start();
			if (isLocked) {
				// uiautomator cannot always read this old release: "could not get
				// idle state". The picture shows its page then.
				stillRuns(pid);
				if (!inFront().includes(`${APP}/`)) throw new Error(inFront());
				return { inFront: true, screen: screen().slice(0, 200), shot: shot() };
			}
			return { ...(await oldWork.leave(device)), shot: shot() };
		};
		const left = await use().catch(async (error) => {
			// Up to 1.7.0 Kite could hang at its start, or end when Google Play
			// services restarted. The new release gets no second try.
			const firstTry = String(error.message).slice(0, 200);
			const firstShot = shot();
			uninstall();
			return { firstTry, firstShot, ...(await use()) };
		});
		return { version: version(), ...left };
	});
	await check("UP-2", "The new release installs over it", async () => {
		const before = version();
		sh("input keyevent 3");
		await sleep(3000);
		device.disconnect();
		adb(["install", "-r", next], { timeout: 170000 });
		const after = version();
		if (before.code >= after.code) throw new Error(JSON.stringify(after));
		return { before, after };
	});
	await check(
		"UP-3",
		"Project, unsaved text, settings and API key are still there",
		async () => {
			const pid = await start();
			if (isLocked) return { skipped: inside, screen: await waitFor(HOME) };
			const found = await oldWork.find(device, provider);
			stillRuns(pid);
			return { ...found, shot: shot() };
		},
	);
	await check("REL-1", "The new release starts on a clean device", async () => {
		device.disconnect();
		uninstall();
		install(next);
		const pid = await start();
		const screen = await waitFor(HOME);
		restartPlayServices();
		await sleep(5000);
		stillRuns(pid);
		if (/undefined|NaN|\[object/.test(screen)) throw new Error(screen);
		return { version: version(), screen: screen.slice(0, 300), shot: shot() };
	});
	await check("REL-2", "It is a release build", async () => {
		const flags = sh(`dumpsys package ${APP} | grep -m1 " flags=\\["`);
		const asApp = sh(`run-as ${APP} id 2>&1 || true`);
		const sockets = sh("cat /proc/net/unix | grep webview_devtools || true");
		const evidence = { flags, asApp, sockets, isLocked };
		if (
			!/ HAS_CODE/.test(flags) ||
			/DEBUGGABLE/.test(flags) ||
			/uid=/.test(asApp)
		)
			throw new Error(JSON.stringify(evidence));
		if (isLocked && sockets) throw new Error(JSON.stringify(evidence));
		return evidence;
	});
	provider.stop();
	device.disconnect();
	finish();
}

async function check(id, title, run) {
	console.log(`\n▶ ${id} ${title}`);
	const result = { id, title, status: "PASS" };
	try {
		result.evidence = await run();
		if (result.evidence.skipped) result.status = "SKIPPED";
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
	const lines = log.split("\n");
	const crashes = lines.filter((line) =>
		/Process: com\.kite|ANR in com\.kite|Fatal signal.*com\.kite/.test(line),
	);
	const story = lines.filter((line) =>
		/com\.kite|Killing|Force (stop|finish|remov)|START u0|webview|boot_completed/i.test(
			line,
		),
	);
	fs.writeFileSync(path.join(out, "logcat.txt"), story.slice(-4000).join("\n"));
	const facts = {
		android: sh("getprop ro.build.version.release"),
		api: sh("getprop ro.build.version.sdk"),
		device: sh("getprop ro.product.model"),
		image: sh("getprop ro.build.type"),
		bytes: fs.statSync(next).size,
		crashes,
	};
	fs.writeFileSync(
		path.join(out, "results.json"),
		JSON.stringify({ facts, results }, null, "\t"),
	);
	const failed = results.filter((it) => it.status === "FAIL");
	console.log(
		`\n${results.length - failed.length} of ${results.length}`,
		facts,
	);
	process.exit(failed.length || crashes.length ? 1 : 0);
}

/** The storage of a phone that just started opens a little after its screen. */
async function storageOpen() {
	for (let tries = 1; ; tries++) {
		try {
			oldWork.makeProject(sh);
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

async function start() {
	sh(`am start -W -n ${APP}/com.foxdebug.acode.MainActivity`);
	const pid = sh(`pidof ${APP} || true`);
	await sleep(15000);
	return pid;
}

function inFront() {
	return sh("dumpsys activity activities | grep -m2 Resumed || true");
}

/** As it does after each of its updates. */
function restartPlayServices() {
	sh("am force-stop com.google.android.gms");
}

function stillRuns(pid) {
	const now = sh(`pidof ${APP} || true`);
	if (!pid || now !== pid)
		throw new Error(
			`Kite ended: process ${pid || "none"}, now ${now || "none"}`,
		);
}

function version() {
	const text = sh(`dumpsys package ${APP} | grep -m2 version`);
	return {
		name: text.match(/versionName=(\S+)/)?.[1],
		code: Number(text.match(/versionCode=(\d+)/)?.[1]),
	};
}

/** All text on the screen, once `text` is part of it. */
async function waitFor(text) {
	for (let i = 0; i < 20; i++) {
		const all = screen();
		if (all.includes(text)) return all;
		await sleep(2000);
	}
	throw new Error(
		`"${text}" is not on the screen: ${screen().slice(0, 300)}\nIn front: ${inFront()}\nKite's process: ${sh(`pidof ${APP} || true`)}`,
	);
}

function screen(raw) {
	const file = "/sdcard/kite-screen.xml";
	// Its own words when it fails: a slow phone is not an empty screen.
	const said = sh(`: > ${file}; uiautomator dump ${file} 2>&1 || true`);
	const xml = sh(`cat ${file} 2>/dev/null || true`);
	if (raw) return xml;
	if (!xml) return `(uiautomator: ${said})`;
	return [...xml.matchAll(/(?:text|content-desc)="([^"]+)"/g)]
		.map((it) => it[1])
		.join(" | ");
}

function shot() {
	const file = `release-${++shots}.png`;
	screenshot(path.join(out, file));
	return file;
}
