/**
 * Runs Kite Cloud on this computer for development and tests.
 *
 *   node dev-server.js            uses the real provider and GitHub from env
 *   node dev-server.js --fake     fake GitHub sign-in and a fake model, so the
 *                                 whole no-key journey can be tried offline
 */
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import createApp from "./src/app.js";
import memoryStore from "./src/memoryStore.js";

/**
 * @param {{port?: number, env?: Record<string, string>, fetch?: typeof fetch}} [options]
 */
export function startDevServer({ port = 8787, env = process.env, fetch: send = fetch } = {}) {
	const app = createApp({ store: memoryStore(), env, fetch: send });
	const server = createServer(async (req, res) => {
		const chunks = [];
		for await (const chunk of req) chunks.push(chunk);
		const body = chunks.length ? Buffer.concat(chunks) : undefined;
		const request = new Request(`http://127.0.0.1:${port}${req.url}`, {
			method: req.method,
			headers: req.headers,
			body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
		});
		const response = await app(request);
		res.writeHead(response.status, Object.fromEntries(response.headers));
		res.end(Buffer.from(await response.arrayBuffer()));
	});
	return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

/** GitHub and a model, both pretend, for trying Kite Cloud offline. */
export function fakeNetwork(model = defaultFakeModel) {
	let polls = 0;
	return async (url, init = {}) => {
		const reply = (data, status = 200) =>
			new Response(JSON.stringify(data), {
				status,
				headers: { "Content-Type": "application/json" },
			});
		if (url.endsWith("/login/device/code")) {
			polls = 0;
			return reply({
				device_code: "dev-device",
				user_code: "KITE-1234",
				verification_uri: "https://github.com/login/device",
				interval: 1,
				expires_in: 900,
			});
		}
		if (url.endsWith("/login/oauth/access_token")) {
			return ++polls < 2
				? reply({ error: "authorization_pending" })
				: reply({ access_token: "gho_fake" });
		}
		if (url.endsWith("/user")) return reply({ id: 1, login: "kite-tester" });
		if (url.endsWith("/chat/completions")) return model(JSON.parse(init.body));
		return reply({ message: "not found" }, 404);
	};
}

function defaultFakeModel(body) {
	const last = body.messages[body.messages.length - 1];
	return new Response(
		JSON.stringify({
			choices: [
				{
					message: { role: "assistant", content: `Kite Cloud (fake model) got: ${String(last.content).slice(0, 80)}` },
					finish_reason: "stop",
				},
			],
			usage: { prompt_tokens: 50, completion_tokens: 10 },
		}),
		{ status: 200, headers: { "Content-Type": "application/json" } },
	);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	const fake = process.argv.includes("--fake");
	const env = fake
		? {
				MODEL: "kite-fake-model",
				PROVIDER_NAME: "Fake provider",
				UPSTREAM_URL: "https://fake.example/v1",
				UPSTREAM_KEY: "fake",
				GITHUB_CLIENT_ID: "fake",
				DAILY_REQUESTS: process.env.DAILY_REQUESTS || "150",
				...process.env,
			}
		: process.env;
	const port = Number(process.env.PORT || 8787);
	await startDevServer({ port, env, fetch: fake ? fakeNetwork() : fetch });
	console.log(`Kite Cloud dev server on http://127.0.0.1:${port}${fake ? " (fake)" : ""}`);
}
