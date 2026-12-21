/**
 * Kite Cloud: lets a signed-in Kite user run the agent without their own
 * provider key. The provider key stays here, on the server. Each request is
 * checked against the user's daily plan and written to a usage ledger
 * (counts only: never prompts or code).
 *
 * Runs on Cloudflare Workers (see index.js) and under Node for tests and
 * local development (see dev-server.js). Storage and the network are
 * passed in, so the same code runs everywhere.
 */

const SESSION_DAYS = 90;
const MAX_BODY = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;

/**
 * @typedef {object} Store
 * @property {(githubId: number, login: string) => Promise<{id: string, login: string}>} upsertUser
 * @property {(hash: string, userId: string, expires: number) => Promise<void>} addSession
 * @property {(hash: string) => Promise<{id: string, login: string}|null>} userForSession
 * @property {(hash: string) => Promise<void>} removeSession
 * @property {(entry: {userId: string, at: number, model: string, input: number, output: number, status: number}) => Promise<void>} addUsage
 * @property {(userId: string, since: number) => Promise<{requests: number, tokens: number}>} usageSince
 * @property {(userId: string, limit: number) => Promise<Array<{at: number, model: string, input: number, output: number, status: number}>>} recentUsage
 * @property {(userId: string) => Promise<void>} removeUser
 */

/**
 * @param {{store: Store, env: Record<string, string>, fetch?: typeof fetch, now?: () => number}} deps
 * @returns {(request: Request) => Promise<Response>}
 */
export default function createApp({ store, env, fetch: send = fetch, now = Date.now }) {
	const plan = {
		name: env.PLAN_NAME || "Free",
		dailyRequests: Number(env.DAILY_REQUESTS || 150),
		dailyTokens: Number(env.DAILY_TOKENS || 1500000),
		maxOutputTokens: Number(env.MAX_OUTPUT_TOKENS || 8192),
	};
	const model = env.MODEL;
	const github = env.GITHUB_URL || "https://github.com";
	const githubApi = env.GITHUB_API_URL || "https://api.github.com";

	return async function handle(request) {
		if (request.method === "OPTIONS") return cors(new Response(null, { status: 204 }));
		try {
			return cors(await route(request));
		} catch (error) {
			return cors(json({ error: { message: error?.message || "Server error" } }, 500));
		}
	};

	async function route(request) {
		const { pathname } = new URL(request.url);
		const method = request.method;
		if (method === "GET" && pathname === "/v1/status") return status();
		if (method === "POST" && pathname === "/v1/auth/device") return startSignIn();
		if (method === "POST" && pathname === "/v1/auth/token") return finishSignIn(request);
		const user = await signedIn(request);
		if (!user) {
			return json(
				{ error: { code: "kite_signed_out", message: "Sign in to Kite Cloud again." } },
				401,
			);
		}
		if (method === "GET" && pathname === "/v1/me") return me(user);
		if (method === "POST" && pathname === "/v1/chat/completions") {
			return chat(request, user);
		}
		if (method === "POST" && pathname === "/v1/signout") {
			await store.removeSession(await tokenHash(request));
			return json({ ok: true });
		}
		if (method === "DELETE" && pathname === "/v1/me") {
			await store.removeUser(user.id);
			return json({ ok: true, deleted: true });
		}
		return json({ error: { message: "Not found" } }, 404);
	}

	function status() {
		return json({
			ok: Boolean(model && env.UPSTREAM_URL && env.UPSTREAM_KEY && env.GITHUB_CLIENT_ID),
			plan,
			model,
			provider: env.PROVIDER_NAME || "",
			retentionDays: Number(env.RETENTION_DAYS || 90),
			signIn: ["github"],
		});
	}

	/** GitHub device flow, step 1: a code the user enters on github.com. */
	async function startSignIn() {
		const response = await send(`${github}/login/device/code`, {
			method: "POST",
			headers: { Accept: "application/json", "Content-Type": "application/json" },
			body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, scope: "" }),
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok || !data.device_code) {
			return json({ error: { message: "GitHub sign-in is not available right now." } }, 502);
		}
		return json({
			deviceCode: data.device_code,
			userCode: data.user_code,
			verificationUri: data.verification_uri,
			interval: data.interval || 5,
			expiresIn: data.expires_in || 900,
		});
	}

	/**
	 * Step 2: once the user approved, swap the device code for a Kite
	 * session. GitHub's token is used once to read the user and then dropped.
	 */
	async function finishSignIn(request) {
		const { deviceCode } = await readJson(request);
		if (!deviceCode) return json({ error: { message: "deviceCode is required" } }, 400);
		const response = await send(`${github}/login/oauth/access_token`, {
			method: "POST",
			headers: { Accept: "application/json", "Content-Type": "application/json" },
			body: JSON.stringify({
				client_id: env.GITHUB_CLIENT_ID,
				device_code: deviceCode,
				grant_type: "urn:ietf:params:oauth:grant-type:device_code",
			}),
		});
		const data = await response.json().catch(() => ({}));
		if (data.error === "authorization_pending" || data.error === "slow_down") {
			return json({ pending: true, interval: data.interval });
		}
		if (!data.access_token) {
			return json(
				{ error: { message: data.error_description || "Sign-in was not completed." } },
				400,
			);
		}
		const profile = await send(`${githubApi}/user`, {
			headers: {
				Authorization: `Bearer ${data.access_token}`,
				Accept: "application/vnd.github+json",
				"User-Agent": "kite-cloud",
			},
		});
		const account = await profile.json().catch(() => ({}));
		if (!profile.ok || !account.id) {
			return json({ error: { message: "Could not read your GitHub account." } }, 502);
		}
		const user = await store.upsertUser(account.id, account.login);
		const token = randomToken();
		await store.addSession(await sha256(token), user.id, now() + SESSION_DAYS * DAY);
		return json({ token, user: { login: user.login } });
	}

	async function me(user) {
		const usage = await todayUsage(user);
		return json({
			user: { login: user.login },
			plan,
			model,
			provider: env.PROVIDER_NAME || "",
			usage,
			recent: await store.recentUsage(user.id, 20),
		});
	}

	async function todayUsage(user) {
		const start = dayStart(now());
		const used = await store.usageSince(user.id, start);
		return {
			requests: used.requests,
			tokens: used.tokens,
			limitRequests: plan.dailyRequests,
			limitTokens: plan.dailyTokens,
			resetAt: new Date(start + DAY).toISOString(),
		};
	}

	/** OpenAI-compatible chat, sent on with the server's provider key. */
	async function chat(request, user) {
		const length = Number(request.headers.get("content-length") || 0);
		if (length > MAX_BODY) {
			return json({ error: { message: "The request is too large for Kite Cloud." } }, 413);
		}
		const body = await readJson(request);
		if (body.model && body.model !== model) {
			// Never swap the model silently: the user sees what they asked for.
			return json(
				{
					error: {
						code: "kite_model",
						message: `Kite Cloud runs ${model}. Pick it in the model list.`,
					},
				},
				400,
			);
		}
		const usage = await todayUsage(user);
		if (usage.requests >= usage.limitRequests || usage.tokens >= usage.limitTokens) {
			return json(
				{
					error: {
						code: "kite_quota",
						message: `Today's Kite Cloud limit is used up (${usage.requests}/${usage.limitRequests} requests, ${usage.tokens}/${usage.limitTokens} tokens). It resets at ${usage.resetAt}. You can add your own API key to keep going.`,
						resetAt: usage.resetAt,
					},
				},
				429,
			);
		}
		const forwarded = {
			...body,
			model,
			stream: false,
			max_tokens: Math.min(Number(body.max_tokens) || plan.maxOutputTokens, plan.maxOutputTokens),
		};
		let upstream;
		try {
			upstream = await send(`${env.UPSTREAM_URL.replace(/\/+$/, "")}/chat/completions`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${env.UPSTREAM_KEY}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(forwarded),
			});
		} catch {
			await record(user, 0, 0, 502);
			return json({ error: { message: "The model provider could not be reached." } }, 502);
		}
		const text = await upstream.text();
		let data = null;
		try {
			data = JSON.parse(text);
		} catch {
			// handled below
		}
		if (!upstream.ok) {
			await record(user, 0, 0, upstream.status);
			// The user has no key to fix: a provider auth error is ours.
			if (upstream.status === 401 || upstream.status === 403) {
				return json(
					{ error: { message: "Kite Cloud cannot use its model right now. Try again later." } },
					503,
				);
			}
			const message =
				data?.error?.message || `The model provider answered ${upstream.status}.`;
			return json({ error: { message } }, upstream.status >= 500 ? 502 : upstream.status);
		}
		if (!data) {
			await record(user, 0, 0, 502);
			return json({ error: { message: "The model provider sent an unreadable answer." } }, 502);
		}
		const input = Number(data.usage?.prompt_tokens || 0);
		const output = Number(data.usage?.completion_tokens || 0);
		await record(user, input, output, 200);
		const after = usage.requests + 1;
		return json(data, 200, {
			"X-Kite-Usage": `${after}/${usage.limitRequests}`,
		});
	}

	function record(user, input, output, code) {
		return store.addUsage({ userId: user.id, at: now(), model, input, output, status: code });
	}

	async function signedIn(request) {
		const hash = await tokenHash(request);
		return hash ? store.userForSession(hash) : null;
	}
}

async function tokenHash(request) {
	const match = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "");
	return match ? sha256(match[1]) : "";
}

async function readJson(request) {
	try {
		return (await request.json()) || {};
	} catch {
		return {};
	}
}

export function dayStart(time) {
	const date = new Date(time);
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export async function sha256(text) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return `kc_${btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" })[c])}`;
}

function json(data, status = 200, headers = {}) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});
}

function cors(response) {
	const headers = new Headers(response.headers);
	headers.set("Access-Control-Allow-Origin", "*");
	headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
	headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
	headers.set("Access-Control-Expose-Headers", "X-Kite-Usage");
	return new Response(response.body, { status: response.status, headers });
}
