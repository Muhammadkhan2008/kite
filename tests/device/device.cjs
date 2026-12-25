// Talks to an Android emulator or phone: adb for the system, the WebView's
// DevTools for the app's page. Needs a debug build of Kite.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const page = require("./page.cjs");

const APP = "com.kite.editor";
const ADB = process.env.ADB || "adb";
const STEPS =
	"pointerdown,pointerup,touchstart,touchend,mousedown,mouseup,click";
/** Catches the next touch, so that it does nothing in Kite. */
const CATCH_TAPS = `window.__tap = null;
	const names = data.split(",");
	const stop = (e) => {
		e.preventDefault();
		e.stopImmediatePropagation();
		if (e.type === "pointerdown") window.__tap = [e.clientX, e.clientY];
	};
	window.__untap = () => names.forEach((t) => removeEventListener(t, stop, true));
	names.forEach((t) => addEventListener(t, stop, { capture: true, passive: false }));
	return 1;`;
/** Lets go of the touches in any case: all later clicks would be lost too. */
const LANDED = `try {
		const at = await until(() => window.__tap, 8000);
		await sleep(400);
		return at;
	} catch {
		return null;
	} finally {
		window.__untap();
	}`;
const lostTaps = [];
let offset;

module.exports = {
	APP,
	adb,
	sh,
	asApp,
	js: page.js,
	pageErrors: page.errors,
	tap,
	tapAt,
	hold,
	keyboardShown,
	lostTaps,
	screenshot,
	sleep: page.sleep,
	until: page.until,
	connect,
	isConnected: page.isOpen,
	disconnect: page.close,
};

function adb(args, options = {}) {
	return execFileSync(ADB, args, {
		encoding: "utf8",
		timeout: 60000,
		maxBuffer: 64 << 20,
		stdio: ["ignore", "pipe", "pipe"],
		...options,
	});
}

/** Runs a command as the shell user, which is "another app" for Kite. */
function sh(command, options) {
	return adb(["shell", command], options).trim();
}

/** Runs a script as Kite itself, in its private folder (debug builds). */
function asApp(script) {
	const file = "/data/local/tmp/kite-check.sh";
	fs.writeFileSync("/tmp/kite-check.sh", script);
	adb(["push", "/tmp/kite-check.sh", file]);
	return sh(`run-as ${APP} sh ${file}`);
}

async function connect() {
	offset = null;
	const pid = await page.until(
		() => sh(`pidof ${APP} || true`).split(" ")[0],
		30000,
	);
	const target = `localabstract:webview_devtools_remote_${pid}`;
	adb(["forward", `tcp:${page.PORT}`, target]);
	await page.open();
}

/** A real finger tap (adb), on an element of the page. */
async function tap(selector, text = "") {
	sh(`input tap ${(await place(selector, text)).join(" ")}`);
	await page.sleep(400);
}

/** A real finger that stays on an element. */
async function hold(selector, ms) {
	const at = (await place(selector)).join(" ");
	sh(`input swipe ${at} ${at} ${ms}`);
}

/** The middle of an element, on the screen. */
async function place(selector, text = "") {
	const at = await page.js(
		`const find = () => until(() => $$(data.selector).find((e) => e.offsetParent !== null && (!data.text || e.textContent.includes(data.text))), 15000);
		let el = await find();
		el.scrollIntoView({ block: "nearest", inline: "nearest" });
		// The keyboard and the panels slide: wait until it stands still.
		let last = "";
		let still = 0;
		await until(async () => {
			// A list that was drawn again has a new one in its place.
			if (!el.isConnected) el = await find();
			const { x, y } = el.getBoundingClientRect();
			still = last === x + " " + y ? still + 1 : 0;
			last = x + " " + y;
			return still > 3;
		}, 8000);
		const box = el.getBoundingClientRect();
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };`,
		{ selector, text },
	);
	return onScreen(at.x, at.y);
}

/** A tap on a point of the page; with `ms` the finger stays there. */
async function tapAt(x, y, ms = 0) {
	const at = (await onScreen(x, y)).join(" ");
	sh(ms ? `input swipe ${at} ${at} ${ms}` : `input tap ${at}`);
}

async function onScreen(x, y) {
	const { scale, left, top } = await screenOffset();
	return [x * scale + left, y * scale + top].map(Math.round);
}

/** Where the page starts on the screen: taps once and asks where it landed. */
async function screenOffset() {
	if (offset) return offset;
	const [w, h] = sh("wm size | tail -n 1")
		.match(/(\d+)x(\d+)/)
		.slice(1)
		.map(Number);
	const wide = await page.js("innerWidth > innerHeight");
	const x = Math.round((wide ? h : w) / 2);
	const y = Math.round((wide ? w : h) / 2);
	const landed = await landingPoint(x, y);
	const scale = await page.js("devicePixelRatio");
	offset = {
		scale,
		left: x - landed[0] * scale,
		top: y - landed[1] * scale,
	};
	return offset;
}

/** A busy emulator loses a touch now and then. That is noted, not hidden. */
async function landingPoint(x, y) {
	for (let attempt = 1; attempt <= 3; attempt++) {
		await page.js(CATCH_TAPS, STEPS);
		sh(`input tap ${x} ${y}`);
		const landed = await page.js(LANDED);
		if (landed) return landed;
		lostTaps.push({ attempt, x, y, phone: inputState() });
	}
	throw new Error(`3 taps never reached the page: ${lostTaps.at(-1).phone}`);
}

/** Which window Android gives the touches to. */
function inputState() {
	const windows = sh(
		"dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' || true",
	);
	const input = sh(
		"dumpsys input | sed -n '/Input Dispatcher State/,$p' | head -n 60 || true",
	);
	return `${windows}\n${input}`.slice(0, 5000);
}

function keyboardShown() {
	const state = sh("dumpsys input_method | grep mInputShown || true");
	return /mInputShown=true/.test(state);
}

function screenshot(file) {
	const png = execFileSync(ADB, ["exec-out", "screencap", "-p"], {
		timeout: 30000,
		maxBuffer: 64 << 20,
	});
	fs.writeFileSync(file, png);
}
