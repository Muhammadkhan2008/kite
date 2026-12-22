import webview from "lib/webview";
import drive from "./pageDriver";

const LOAD_LIMIT = 15000;
/** Time a page gets for its first requests and drawing. */
const SETTLE = 1500;
const AFTER_STEP = 350;
const MAX_STEPS = 30;
const MAX_WAIT = 10000;
/** Servers on this phone or in its own network. */
const LOCAL =
	/^(localhost|0\.0\.0\.0|\[::1\]|(127|10)(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|[\w-]+\.local)$/i;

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
 */

/**
 * Opens a page at its own address in a browser nobody sees, uses it like a
 * person when there are steps, and says what happened. It has its own storage
 * and no way to Kite's. Only the user's own pages are used: a click on a
 * website could buy or send something.
 * @param {string} url
 * @param {Array<{action: string, target?: string, text?: string}>} [steps]
 * @param {AbortSignal} [signal]
 * @returns {Promise<PageReport>}
 */
export default async function checkPage(url, steps = [], signal) {
	if (steps.length && !isLocal(url)) {
		throw new Error("steps only work on a local server, not on a website");
	}
	const report = { errors: [], failed: [], dialogs: [], steps: [] };
	const page = await webview.create({
		mode: "hidden",
		incognito: true,
		unattended: true,
	});
	const close = () => page.destroy().catch(() => {});
	signal?.addEventListener("abort", close, { once: true });
	listen(page, url, report);
	try {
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
		return { ...report, ...(await inPage(page, { action: "look" })) };
	} catch (error) {
		if (!signal?.aborted) throw error;
		throw Object.assign(new Error("Stopped"), { name: "AbortError" });
	} finally {
		signal?.removeEventListener("abort", close);
		await close();
	}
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
	const loaded = page.waitForLoad(LOAD_LIMIT).catch((error) => {
		if (!/timed out/i.test(error.message)) return error;
		report.errors.push(`The page still loads after ${LOAD_LIMIT / 1000} s.`);
	});
	await page.loadURL(url);
	const failure = await loaded;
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
	if (!["click", "type", "press", "read"].includes(action)) {
		return `${label}: Failed: use click, type, press, read or wait`;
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
	const at = await page.evaluate("location.href");
	if ((step.action !== "look" || !page.isIsolated) && !isLocal(at)) {
		throw new Error(`The page went to ${at}, which is not a local page.`);
	}
	const script = `JSON.stringify((${drive})(${JSON.stringify(step)}))`;
	return JSON.parse(await page.evaluate(script));
}

function isLocal(url) {
	return LOCAL.test(new URL(url).hostname);
}

function wait(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
