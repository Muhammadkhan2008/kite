// An OpenAI-compatible provider that answers from a script, so the agent can
// be tested without a real key. /v1 behaves normally. /strict/v1 behaves like
// picky relays: it refuses tools, max_tokens and temperature, so Kite has to
// find another way. Neither sends CORS headers. /app/ is a small web app.
const http = require("node:http");

const APP = {
	"/app/": [
		"text/html",
		`<!DOCTYPE html><title>Calculator</title><output id="result">0</output>
<div><button>7</button><button>8</button><button>*</button><button>=</button></div>
<p id="notes"></p><img src="missing.png"><script type="module" src="main.js"></script>`,
	],
	"/app/main.js": [
		"text/javascript",
		`const result = document.getElementById("result");
const note = (text) => document.getElementById("notes").append(text + ". ");
let sum = "";
for (const button of document.querySelectorAll("button")) {
	button.onclick = () => {
		sum = button.textContent === "=" ? String(eval(sum)) : sum + button.textContent;
		result.textContent = sum;
	};
}
localStorage.setItem("check", "Storage works");
note(localStorage.getItem("check"));
let frames = 0;
requestAnimationFrame(function draw() {
	if (++frames === 20) note("It draws at " + innerWidth + "x" + innerHeight);
	else requestAnimationFrame(draw);
});`,
	],
};
const REFUSED = ["tools", "max_tokens", "temperature"];
/** What every answer says it cost. */
const USAGE = { prompt_tokens: 1200, completion_tokens: 40 };

module.exports = function fakeProvider(port) {
	const requests = [];
	let failures = 0;
	let script = [];
	let asked = false;
	const server = http.createServer(async (request, response) => {
		if (request.url.startsWith("/app/")) return page(response, request.url);
		if (request.url.endsWith("/models"))
			return reply(response, 200, { data: [{ id: "test-model" }] });
		// The hidden browser also asks for /favicon.ico: that is no question.
		if (request.method !== "POST") return page(response, request.url);
		let raw = "";
		for await (const part of request) raw += part;
		const body = raw ? JSON.parse(raw) : {};
		asked = true;
		requests.push({
			url: request.url,
			body,
			agent: request.headers["user-agent"],
			key: request.headers.authorization || "",
		});
		if (failures > 0) {
			failures--;
			return reply(response, 502, { error: { message: "Bad gateway" } });
		}
		const refused =
			request.url.startsWith("/strict") && REFUSED.find((it) => it in body);
		if (refused)
			return reply(response, 400, {
				error: {
					message: `Unsupported parameter: '${refused}' is not supported with this model.`,
					param: refused,
				},
			});
		const step = script.shift() || { text: "Done." };
		if (step.wait) await new Promise((done) => setTimeout(done, step.wait));
		if (body.stream) return stream(response, step);
		reply(response, 200, {
			choices: [{ message: toMessage(step), finish_reason: reason(step) }],
			usage: USAGE,
		});
	});
	return {
		requests,
		/** Steps: {text} or {tool, args}, one per request; wait: a slow answer, in ms. */
		play(steps) {
			script = [...steps];
			requests.length = 0;
		},
		/** Kite was set up with this provider by an earlier check. */
		wasAsked: () => asked,
		failNext(times) {
			failures = times;
		},
		start: () =>
			new Promise((resolve) => server.listen(port, "0.0.0.0", resolve)),
		stop: () => server.close(),
	};
};

function page(response, url) {
	const [type, text] = APP[url] || [];
	response.writeHead(text ? 200 : 404, {
		"content-type": type || "text/plain",
	});
	response.end(text);
}

function reply(response, status, body) {
	response.writeHead(status, { "content-type": "application/json" });
	response.end(JSON.stringify(body));
}

function stream(response, step) {
	response.writeHead(200, { "content-type": "text/event-stream" });
	const send = (delta, finish = null) => {
		const choice = { index: 0, delta, finish_reason: finish };
		response.write(`data: ${JSON.stringify({ choices: [choice] })}\n\n`);
	};
	for (const word of (step.text || "").split(/(?<= )/))
		if (word) send({ content: word });
	if (step.tool) send({ tool_calls: [toCall(step)] });
	send({}, reason(step));
	const cost = JSON.stringify({ choices: [], usage: USAGE });
	response.write(`data: ${cost}\n\n`);
	response.end("data: [DONE]\n\n");
}

function toMessage(step) {
	const message = { role: "assistant", content: step.text || "" };
	if (step.tool) message.tool_calls = [toCall(step)];
	return message;
}

function toCall({ tool, args }) {
	return {
		index: 0,
		id: `call_${tool}_${Date.now()}`,
		type: "function",
		function: { name: tool, arguments: JSON.stringify(args) },
	};
}

function reason(step) {
	return step.tool ? "tool_calls" : "stop";
}
