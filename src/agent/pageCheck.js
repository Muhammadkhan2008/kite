import webview from "lib/webview";
import inOwnNetwork from "utils/ownNetwork";
import drive from "./pageDriver";

const LOAD_LIMIT = 15000;
/** A page that is stuck in a loop never answers. */
const ANSWER_LIMIT = 10000;
/** Time a page gets for its first requests and drawing. */
const SETTLE = 1500;
const AFTER_STEP = 350;
const MAX_STEPS = 30;
const MAX_WAIT = 10000;
/** How wide the picture of a phone's screen gets: enough to read it. */
const PHONE_WIDTH = 540;
/** The window of a desktop browser. */
const DESKTOP = { width: 1280, height: 800, userAgentMode: "desktop" };
const STUCK =
	"The page does not answer. Its script may run in an endless loop.";

/**
 * @typedef {object} PageReport
 * @property {number} [status] HTTP status when the page itself failed
 * @property {string} title
 * @property {string} text
 * @property {string[]} errors
 * @property {string[]} failed files that did not load
 * @property {string[]} [dialogs]
 * @property {string[]} [steps] what each step did
 * @property {string[]} [controls] buttons and fields
 * @property {string[]} [asked] other servers it took something from
 * @property {string} [picture] data URL of what it shows at the end
 * @property {number} [unseen] videos and frames, which stay empty in it
 */

/**
 * Opens a page at its own address in a browser nobody sees, uses it like a
 * person when there are steps, and says what happened. It has its own storage
 * and no way to Kite's. Only the user's own pages are used: a click on a
 * website could buy or send something.
 * @param {string} url
 * @param {Array<{action: string, target?: string, text?: string}>} [steps]
 * @param {AbortSignal} [signal]
 * @param {boolean} [isDesktop] in a wide window instead of on a phone
 * @returns {Promise<PageReport>}
 */
export default async function checkPage(url, steps = [], signal, isDesktop) {
	if (steps.length && !isLocal(url)) {
		throw new Error("steps only work on a local server, not on a website");
	}
	const opening = webview.create({
		mode: "hidden",
		incognito: true,
		unattended: true,
		...(isDesktop && DESKTOP),
	});
	try {
		const work = limited(opening, "The hidden browser did not start").then(
			(page) =>
				visit(page, url, steps, isDesktop ? DESKTOP.width : PHONE_WIDTH),
		);
		return await Promise.race([work, stopped(signal)]);
	} finally {
		const closing = opening.then((page) => page.destroy());
		await limited(closing, "The page did not close").catch(console.warn);
	}
}

async function visit(page, url, steps, width) {
	const report = { errors: [], failed: [], dialogs: [], steps: [] };
	listen(page, url, report);
	// Without its own profile it has the cookies of Kite's browser: a
	// website would show the agent what only the user may see.
	if (!page.isIsolated && !isLocal(url)) {
		throw new Error(
			"This phone's Android System WebView is too old to open websites apart from the user's logins. Read it with read_url.",
		);
	}
	await load(page, url, report);
	await wait(SETTLE);
	for (const step of steps.slice(0, MAX_STEPS)) {
		report.steps.push(await run(page, step));
	}
	return {
		...report,
		...(await inPage(page, { action: "look" })),
		...(await pictureOf(page, width)),
	};
}

/** Without one the words must be enough: an old phone may not draw it. */
async function pictureOf(page, width) {
	try {
		const unseen = await inPage(page, { action: "still" });
		await wait(AFTER_STEP);
		const picture = await limited(page.capture(width), STUCK);
		return { picture, unseen };
	} catch (error) {
		console.warn("No picture of the page:", error);
		return {};
	}
}

/** Rejects when the user stops the task. */
function stopped(signal) {
	return new Promise((_resolve, reject) => {
		const stop = () =>
			reject(Object.assign(new Error("Stopped"), { name: "AbortError" }));
		if (signal?.aborted) stop();
		signal?.addEventListener("abort", stop, { once: true });
	});
}

function listen(page, url, report) {
	const { origin } = new URL(url);
	const short = (address = "") => address.replace(origin, "");
	page.on("consoleMessage", ({ level, message, sourceId, lineNumber }) => {
		// Those are in the list of failed files, with their address.
		if (level !== "error" || /^Failed to load resource/.test(message)) return;
		const place = sourceId ? ` (${short(sourceId)}:${lineNumber})` : "";
		report.errors.push(`${message.slice(0, 400)}${place}`);
	});
	page.on("httpError", ({ url: file, statusCode, isForMainFrame }) => {
		if (isForMainFrame) report.status = statusCode;
		else if (!/\/favicon\.ico$/.test(file))
			report.failed.push(`${short(file)} (HTTP ${statusCode})`);
	});
	page.on("resourceError", ({ url: file, description, isForMainFrame }) => {
		if (!isForMainFrame) report.failed.push(`${short(file)} (${description})`);
	});
	for (const kind of ["Alert", "Confirm", "Prompt"]) {
		page.on(`js${kind}`, ({ message }) => {
			report.dialogs.push(`${kind.toLowerCase()}: ${message}`);
		});
	}
}

/** A page that is still loading after the limit is looked at as it is. */
async function load(page, url, report) {
	const failed = page.waitForLoad(LOAD_LIMIT).then(
		() => null,
		(error) => {
			if (!/timed out/i.test(error.message)) return error;
			report.errors.push(`The page still loads after ${LOAD_LIMIT / 1000} s.`);
			return null;
		},
	);
	await limited(page.loadURL(url), "The hidden browser did not answer");
	const failure = await failed;
	if (failure) {
		throw new Error(
			`${url} could not be opened (${failure.message.replace("WebView failed to load: ", "")}). Is the server running, and on this port?`,
		);
	}
}

async function run(page, step) {
	const { action, target, text } = step || {};
	const label = [action, target && `"${target}"`].filter(Boolean).join(" ");
	if (action === "wait") {
		await wait(Math.min(Number(text) || 1000, MAX_WAIT));
		return `${label}: done`;
	}
	if (!["click", "type", "press", "read", "scroll"].includes(action)) {
		return `${label}: Failed: use click, type, press, read, scroll or wait`;
	}
	const said = await inPage(page, {
		action,
		target: target && String(target),
		text: text && String(text),
	});
	await wait(AFTER_STEP);
	return `${label}: ${said}`;
}

/** Only while it still shows a page of the same kind: a page can lead away. */
async function inPage(page, step) {
	const ask = (script) => limited(page.evaluate(script), STUCK);
	const at = await ask("location.href");
	const isLooking = ["look", "still"].includes(step.action);
	if (!(isLooking && page.isIsolated) && !isLocal(at)) {
		throw new Error(`The page went to ${at}, which is not a local page.`);
	}
	const script = `JSON.stringify((${drive})(${JSON.stringify(step)}))`;
	return JSON.parse(await ask(script));
}

function limited(promise, message) {
	let timer;
	const late = new Promise((_resolve, reject) => {
		timer = setTimeout(() => reject(new Error(message)), ANSWER_LIMIT);
	});
	return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

function isLocal(url) {
	return inOwnNetwork(new URL(url).hostname);
}

function wait(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
