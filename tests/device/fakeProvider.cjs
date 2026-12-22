// An OpenAI-compatible provider that answers from a script, so the agent can
// be tested without a real key. /v1 behaves normally. /strict/v1 behaves like
// picky relays: it refuses tools, max_tokens and temperature, so Kite has to
// find another way. Neither sends CORS headers.
const http = require("node:http");

const REFUSED = ["tools", "max_tokens", "temperature"];

module.exports = function fakeProvider(port) {
	const requests = [];
	let failures = 0;
	let script = [];
	const server = http.createServer(async (request, response) => {
		if (request.url.endsWith("/models"))
			return reply(response, 200, { data: [{ id: "test-model" }] });
		let raw = "";
		for await (const part of request) raw += part;
		const body = raw ? JSON.parse(raw) : {};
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
		if (body.stream) return stream(response, step);
		reply(response, 200, {
			choices: [{ message: toMessage(step), finish_reason: reason(step) }],
		});
	});
	return {
		requests,
		/** Steps: {text} or {tool, args}, one per request. */
		play(steps) {
			script = [...steps];
			requests.length = 0;
		},
		failNext(times) {
			failures = times;
		},
		start: () =>
			new Promise((resolve) => server.listen(port, "0.0.0.0", resolve)),
		stop: () => server.close(),
	};
};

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
