/**
 * Kite Cloud: lets a signed-in Kite user run the agent without their own
 * provider key. The provider key stays here, on the server. Each request is
 * checked against the user's daily plan and written to a usage ledger
 * (counts only: never prompts or code).
 *
 * Runs under Node (server.js, e.g. on Render with Postgres), on Cloudflare
 * Workers (index.js) and in tests (dev-server.js). Storage and the network
 * are passed in, so the same code runs everywhere.
 *
 * Sign-in is Clerk (when CLERK_PUBLISHABLE_KEY is set) or GitHub's device
 * flow. Both look the same to the phone: a code, a page to open, and
 * polling until the user approved.
 */

import adminPage from "./adminPage.js";
import adminRoutes from "./admin.js";
import clerkAuth from "./clerk.js";
import providerPool from "./providerPool.js";
import secretBox from "./secretBox.js";
import settingsOf from "./settings.js";
import signinPage from "./signinPage.js";

const SESSION_DAYS = 90;
const MAX_BODY = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const PENDING_MINUTES = 10;
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ23456789";

/**
 * @typedef {object} Store
 * @property {(id: string, login: string) => Promise<{id: string, login: string}>} upsertUser
 * @property {(id: string) => Promise<{id: string, login: string}|null>} getUser
 * @property {(usageBefore: number, now: number) => Promise<void>} cleanup
 * @property {(entry: {hash: string, userCode: string, expires: number}) => Promise<void>} addPending
 * @property {(userCode: string, userId: string, now: number) => Promise<boolean>} approvePending
 * @property {(hash: string, now: number) => Promise<{userId: string|null}|null>} findPending
 * @property {(hash: string) => Promise<void>} removePending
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
	const settings = settingsOf({ store, env, now });
	const github = env.GITHUB_URL || "https://github.com";
	const githubApi = env.GITHUB_API_URL || "https://api.github.com";
	const publicUrl = String(env.PUBLIC_URL || "").replace(/\/+$/, "");
	const clerk = env.CLERK_PUBLISHABLE_KEY
		? clerkAuth({
				publishableKey: env.CLERK_PUBLISHABLE_KEY,
				origin: publicUrl,
				fetch: send,
				now,
			})
		: null;
	const box = secretBox(env.PROVIDER_KEY_SECRET);
	const pool = providerPool({ store, box, env, fetch: send, now });
	const admin = adminRoutes({ store, pool, box, clerk, env, now, dayStart, settings });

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
		if (method === "GET" && ["/", "/signin", "/admin"].includes(pathname)) return page(pathname);
		if (pathname.startsWith("/v1/admin/")) return admin(request, pathname);
		if (method === "POST" && pathname === "/v1/auth/approve") return approve(request);
		if (method === "POST" && pathname === "/v1/auth/device") return startSignIn();
		if (method === "POST" && pathname === "/v1/auth/token") return finishSignIn(request);
		const user = await signedIn(request);
		if (!user) {
			return json(
				{ error: { code: "kite_signed_out", message: "Sign in to Kite Cloud again." } },
				401,
			);
		}
		const leaving =
			(method === "POST" && pathname === "/v1/signout") ||
			(method === "DELETE" && pathname === "/v1/me");
		if (user.blocked && !leaving) {
			return json(
				{
					error: {
						code: "kite_blocked",
						message: "This Kite Cloud account is blocked. You can still use your own API key.",
					},
				},
				403,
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

	/** The plan everyone gets, from the console's settings. */
	async function planOf(current) {
		const value = current || (await settings.get());
		return {
			name: value.planName,
			dailyRequests: value.dailyRequests,
			dailyTokens: value.dailyTokens,
			maxOutputTokens: value.maxOutputTokens,
		};
	}

	async function status() {
		const models = await pool.models();
		const current = await settings.get();
		return json({
			ok: Boolean(
				models.length && !current.maintenance && (clerk ? publicUrl : env.GITHUB_CLIENT_ID),
			),
			plan: await planOf(current),
			announcement: current.announcement,
			maintenance: current.maintenance,
			signupsOpen: current.signupsOpen,
			model: models[0]?.id || "",
			models,
			provider: await providerNames(),
			retentionDays: Number(env.RETENTION_DAYS || 90),
			signIn: [clerk ? "clerk" : "github"],
		});
	}

	/** The providers' names, for the "where your messages go" note. */
	async function providerNames() {
		const names = [...new Set((await pool.all()).map((provider) => provider.name))];
		return names.join(", ");
	}

	function page(pathname) {
		if (pathname === "/" || !clerk) {
			return new Response("Kite Cloud. Open it from the Kite app.", {
				headers: { "Content-Type": "text/plain; charset=utf-8" },
			});
		}
		const render = pathname === "/admin" ? adminPage : signinPage;
		return new Response(render({ ...clerk, publishableKey: env.CLERK_PUBLISHABLE_KEY }), {
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				"X-Frame-Options": "DENY",
				"Referrer-Policy": "no-referrer",
			},
		});
	}

	/** Clerk, step 1: a secret for the phone and a short code it shows. */
	async function clerkStart() {
		const deviceCode = randomToken();
		const userCode = randomCode();
		await store.addPending({
			hash: await sha256(deviceCode),
			userCode,
			expires: now() + PENDING_MINUTES * 60 * 1000,
		});
		return json({
			deviceCode,
			userCode,
			verificationUri: `${publicUrl}/signin?code=${userCode}`,
			interval: 3,
			expiresIn: PENDING_MINUTES * 60,
			method: "clerk",
		});
	}

	/** Clerk, step 2: the sign-in page approves the code for a Clerk user. */
	async function approve(request) {
		if (!clerk) return json({ error: { message: "Not found" } }, 404);
		const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1];
		let identity;
		try {
			identity = await clerk.verify(token);
		} catch (error) {
			return json({ error: { message: error.message } }, 401);
		}
		const { userCode, name } = await readJson(request);
		const code = String(userCode || "").toUpperCase();
		const id = `clerk-${identity.userId}`;
		const known = await store.getUser(id);
		if (known?.blocked) {
			return json({ error: { message: "This Kite Cloud account is blocked." } }, 403);
		}
		if (!known && !(await settings.get()).signupsOpen) {
			return json(
				{ error: { message: "Kite Cloud is not taking new accounts right now. Try again later." } },
				403,
			);
		}
		if (!(await store.approvePending(code, id, now()))) {
			return json(
				{ error: { message: "This code has expired or was used. Start sign-in again in Kite." } },
				400,
			);
		}
		const label = String(name || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60);
		await store.upsertUser(id, label || known?.login || "Kite user");
		return json({ ok: true });
	}

	/** Clerk, step 3: the phone polls until the code was approved. */
	async function clerkFinish(deviceCode) {
		const hash = await sha256(deviceCode);
		const pending = await store.findPending(hash, now());
		if (!pending) {
			return json({ error: { message: "Sign-in expired. Start again." } }, 400);
		}
		if (!pending.userId) return json({ pending: true, interval: 3 });
		await store.removePending(hash);
		return newSession(pending.userId);
	}

	async function newSession(userId) {
		const user = await store.getUser(userId);
		if (!user) return json({ error: { message: "Sign-in was not completed." } }, 400);
		const token = randomToken();
		await store.addSession(await sha256(token), user.id, now() + SESSION_DAYS * DAY);
		return json({ token, user: { login: user.login } });
	}

	/** GitHub device flow, step 1: a code the user enters on github.com. */
	async function startSignIn() {
		if (clerk) return clerkStart();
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
		if (clerk) return clerkFinish(deviceCode);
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
		const known = await store.getUser(`gh-${account.id}`);
		if (known?.blocked) {
			return json({ error: { message: "This Kite Cloud account is blocked." } }, 403);
		}
		if (!known && !(await settings.get()).signupsOpen) {
			return json(
				{ error: { message: "Kite Cloud is not taking new accounts right now. Try again later." } },
				403,
			);
		}
		await store.upsertUser(`gh-${account.id}`, account.login);
		return newSession(`gh-${account.id}`);
	}

	async function me(user) {
		const current = await settings.get();
		const usage = await todayUsage(user, current);
		const models = await pool.models();
		return json({
			user: { login: user.login },
			plan: await planOf(current),
			announcement: current.announcement,
			model: models[0]?.id || "",
			models,
			provider: await providerNames(),
			usage,
			recent: await store.recentUsage(user.id, 20),
		});
	}

	/** Today's use against the plan, or the user's own limits when set. */
	async function todayUsage(user, current) {
		const start = dayStart(now());
		const used = await store.usageSince(user.id, start);
		const own = user.limits || {};
		return {
			requests: used.requests,
			tokens: used.tokens,
			limitRequests: own.dailyRequests ?? current.dailyRequests,
			limitTokens: own.dailyTokens ?? current.dailyTokens,
			resetAt: new Date(start + DAY).toISOString(),
		};
	}

	/** OpenAI-compatible chat, sent on to a provider from the pool. */
	async function chat(request, user) {
		const length = Number(request.headers.get("content-length") || 0);
		if (length > MAX_BODY) {
			return json({ error: { message: "The request is too large for Kite Cloud." } }, 413);
		}
		const current = await settings.get();
		if (current.maintenance) {
			return json({ error: { code: "kite_maintenance", message: current.maintenance } }, 503);
		}
		const models = await pool.models();
		if (!models.length) {
			return json(
				{ error: { message: "Kite Cloud is being set up and cannot answer yet." } },
				503,
			);
		}
		const body = await readJson(request);
		const modelId = body.model || models[0].id;
		if (!models.some((item) => item.id === modelId)) {
			// Never swap the model silently: the user sees what they asked for.
			return json(
				{
					error: {
						code: "kite_model",
						message: `Kite Cloud has no model "${modelId}". Pick one of: ${models.map((item) => item.id).join(", ")}.`,
					},
				},
				400,
			);
		}
		const usage = await todayUsage(user, current);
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
		const modelLimit = current.modelLimits[modelId];
		if (modelLimit) {
			const usedModel = await store.usageSince(user.id, dayStart(now()), modelId);
			if (usedModel.requests >= modelLimit) {
				return json(
					{
						error: {
							code: "kite_quota",
							message: `Today's limit for ${modelId} is used up (${usedModel.requests}/${modelLimit} requests). Pick another model or try again after ${usage.resetAt}.`,
							resetAt: usage.resetAt,
						},
					},
					429,
				);
			}
		}
		const { model: asked, ...rest } = body;
		const cap = current.maxOutputTokens;
		const forwarded = {
			...rest,
			stream: false,
			max_tokens: Math.min(Number(body.max_tokens) || cap, cap),
		};
		const result = await pool.complete(forwarded, modelId, dayStart(now()));
		if (result.error) {
			await record(user, modelId, 0, 0, result.error.status, result.providerId);
			return json({ error: { message: result.error.message } }, result.error.status);
		}
		const data = result.data;
		const input = Number(data.usage?.prompt_tokens || 0);
		const output = Number(data.usage?.completion_tokens || 0);
		await record(user, modelId, input, output, 200, result.providerId);
		return json(data, 200, {
			"X-Kite-Usage": `${usage.requests + 1}/${usage.limitRequests}`,
		});
	}

	function record(user, modelId, input, output, code, providerId = null) {
		return store.addUsage({
			userId: user.id,
			at: now(),
			model: modelId,
			input,
			output,
			status: code,
			providerId,
		});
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

/** Eight letters and digits that are hard to mix up, as XXXX-XXXX. */
function randomCode() {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	const letters = [...bytes].map((byte) => CODE_LETTERS[byte % CODE_LETTERS.length]).join("");
	return `${letters.slice(0, 4)}-${letters.slice(4)}`;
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
