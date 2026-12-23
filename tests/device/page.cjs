// The app's page on the phone, over the WebView's DevTools protocol.
const http = require("node:http");

const PORT = 9333;
const GONE = { error: { message: "the app's page is gone, connect again" } };
const HELPERS = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const until = async (f, ms = 20000) => {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const value = await f();
		if (value) return value;
		await sleep(200);
	}
	throw new Error("waited too long for " + f);
};`;

let socket;
let count = 0;
const waiting = new Map();
/** Uncaught errors of the page. */
const errors = [];

module.exports = { PORT, errors, open, close, isOpen, js, sleep, until };

/** Connects to the page behind the forwarded port. */
async function open() {
	close();
	const target = await until(async () => {
		const pages = await getJson("/json").catch(() => []);
		return pages.find((it) => /localhost\/index/.test(it.url));
	}, 60000);
	const url = new URL(target.webSocketDebuggerUrl);
	const opened = new WebSocket(`ws://127.0.0.1:${PORT}${url.pathname}`);
	socket = opened;
	socket.addEventListener("message", (event) => onMessage(event.data));
	await new Promise((resolve, reject) => {
		socket.addEventListener("open", resolve);
		socket.addEventListener("error", () => {
			// Or it would count as connected, and nobody would try again.
			if (socket === opened) close();
			reject(new Error("DevTools"));
		});
	});
	opened.addEventListener("close", () => {
		if (socket === opened) close();
	});
	await send("Runtime.enable");
}

function close() {
	socket?.close();
	socket = null;
	// The app was ended or its page crashed: nobody answers these any more.
	for (const answer of waiting.values()) answer(GONE);
	waiting.clear();
}

function isOpen() {
	return !!socket;
}

function onMessage(raw) {
	const message = JSON.parse(raw);
	if (message.method === "Runtime.exceptionThrown") {
		const { exception, text } = message.params.exceptionDetails;
		errors.push(
			String(exception?.description || exception?.value || text).slice(0, 400),
		);
	}
	waiting.get(message.id)?.(message);
	waiting.delete(message.id);
}

/**
 * Runs JavaScript in the page. A body with `return` is a function body; sleep,
 * until, $ and $$ are there. `data` is what the caller passes along.
 */
async function js(body, data = null, seconds = 60) {
	const code = /\breturn\b/.test(body) ? body : `return (${body});`;
	const call = send("Runtime.evaluate", {
		expression: `(async (data) => {${HELPERS}\n${code}\n})(${JSON.stringify(data)})`,
		awaitPromise: true,
		returnByValue: true,
		userGesture: true,
	});
	const late = sleep(seconds * 1000).then(() => {
		throw new Error(`no answer in ${seconds} s: ${body.slice(0, 90)}`);
	});
	const { result, error } = await Promise.race([call, late]);
	if (error) throw new Error(error.message);
	if (result.exceptionDetails) {
		const { exception, text } = result.exceptionDetails;
		throw new Error(exception?.description || exception?.value || text);
	}
	return result.result.value;
}

function send(method, params = {}) {
	return new Promise((resolve) => {
		if (!socket) return resolve(GONE);
		const id = ++count;
		waiting.set(id, resolve);
		socket.send(JSON.stringify({ id, method, params }));
	});
}

function getJson(path) {
	return new Promise((resolve, reject) => {
		const request = http.get(
			{ host: "127.0.0.1", port: PORT, path, timeout: 8000 },
			(response) => {
				let body = "";
				response.on("data", (part) => {
					body += part;
				});
				response.on("end", () => {
					try {
						resolve(JSON.parse(body));
					} catch (error) {
						reject(error);
					}
				});
			},
		);
		request.on("error", reject);
	});
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function until(test, ms = 20000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const value = await test();
		if (value) return value;
		await sleep(400);
	}
	throw new Error(`waited ${ms / 1000} s for ${test}`);
}
