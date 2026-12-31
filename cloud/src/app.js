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

import accountsOf from "./accounts.js";
import adminPage from "./adminPage.js";
import adminRoutes from "./admin.js";
import chatOf, { dayStart } from "./chat.js";
import clerkAuth from "./clerk.js";
import errorLog from "./errorLog.js";
import gatewayOf from "./gateway.js";
import gatewayBackup from "./gatewayBackup.js";
import limiter from "./limiter.js";
import readJson from "./packed.js";
import providerPool from "./providerPool.js";
import secretBox from "./secretBox.js";
import settingsOf, { count, planOf } from "./settings.js";
import signinPage from "./signinPage.js";

const SESSION_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

export { dayStart };
const PENDING_MINUTES = 10;
/** Far above what the agent sends, which waits for each answer. */
const CHATS_PER_MINUTE = 120;
/** New accounts a day from one connection; a mobile network shares its addresses. */
const JOINS_PER_DAY = 20;
/** Clerk's test addresses sign in without a mailbox, with a code everyone knows. */
const TEST_ADDRESS = /\+clerk_test@/i;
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
 * @param {{store: Store, env: Record<string, string>, fetch?: typeof fetch, now?: () => number, pause?: (ms: number) => Promise<void>}} deps
 * @returns {(request: Request) => Promise<Response>}
 */
export default function createApp({ store, env, fetch: send = fetch, now = Date.now, pause = sleep }) {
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
	const gateway = gatewayOf({ env, settings, fetch: send, now, pause });
	const pool = providerPool({ store, box, env, fetch: send, now, gateway });
	const backup = gatewayBackup({ store, env, now });
	const accounts = accountsOf({ store, now, dayStart, sha256, secret: env.PROVIDER_KEY_SECRET });
	const errors = errorLog({ now });
	const limits = limiter({ now });
	const joins = limiter({ now, time: DAY });
	const admin = adminRoutes({ store, pool, box, gateway, clerk, env, now, dayStart, settings, accounts, errors, fetch: send });
	const { chat, stop, todayUsage } = chatOf({ store, pool, settings, accounts, now });

	return async function handle(request) {
		if (request.method === "OPTIONS") return cors(new Response(null, { status: 204 }));
		try {
			return cors(await route(request));
		} catch (error) {
			// The cause goes to the log and the console; the user gets its id.
			const id = errors.add(`${request.method} ${routeName(request.url)}`, error);
			return cors(
				json(
					{
						error: {
							code: "kite_server",
							message: `Something went wrong on the Kite Cloud server (error ${id}). Try again in a minute.`,
						},
					},
					500,
				),
			);
		}
	};

	async function route(request) {
		const { pathname } = new URL(request.url);
		// Uptime monitors ask with HEAD: the same answer without its body.
		const method = request.method === "HEAD" ? "GET" : request.method;
		if (method === "GET" && pathname === "/v1/status") return status();
		if (method === "GET" && pathname === "/v1/health") return health();
		if (method === "GET" && ["/", "/signin", "/admin"].includes(pathname)) return page(pathname);
		if (pathname.startsWith("/v1/admin/")) return admin(request, pathname);
		if (pathname === "/v1/gateway/backup") return backup(request);
		if (pathname.startsWith("/v1/auth/")) {
			// The phone asks for its token every few seconds; codes are rare.
			const perMinute = pathname === "/v1/auth/token" ? 240 : 30;
			if (!limits.allow(request, pathname, perMinute)) {
				return json(
					{ error: { code: "kite_slow_down", message: "Too many sign-in attempts. Wait a minute." } },
					429,
				);
			}
		}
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
		if (method === "GET" && pathname === "/v1/me") {
			// A user opens Kite: a question may follow. Not for /v1/status, which
			// the host asks all day long.
			gateway?.wakeEarly();
			return me(user);
		}
		if (method === "POST" && pathname === "/v1/chat/completions") {
			if (!limits.allow(user.id, pathname, CHATS_PER_MINUTE)) {
				return json(
					{ error: { code: "kite_slow_down", message: "Too many requests at once. Wait a minute." } },
					429,
				);
			}
			return chat(request, user);
		}
		if (method === "POST" && pathname === "/v1/chat/stop") {
			return stop(user, String((await readJson(request)).key || ""));
		}
		if (method === "POST" && pathname === "/v1/signout") {
			await store.removeSession(await tokenHash(request));
			return json({ ok: true });
		}
		if (method === "DELETE" && pathname === "/v1/me") {
			await accounts.forget(user.id);
			return json({ ok: true, deleted: true });
		}
		return json({ error: { message: "Not found" } }, 404);
	}

	/** The plan everyone gets, from the console's settings. */
	async function publicPlan(current) {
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
			plan: await publicPlan(current),
			announcement: current.announcement,
			maintenance: current.maintenance,
			upgradeEmail: current.upgradeEmail,
			signupsOpen: current.signupsOpen,
			model: models[0]?.id || "",
			models,
			provider: await providerNames(),
			retentionDays: Number(env.RETENTION_DAYS || 90),
			signIn: [clerk ? "clerk" : "github"],
		});
	}

	/** For the host and for checking which commit runs; no details inside. */
	async function health() {
		const version = String(env.RENDER_GIT_COMMIT || "").slice(0, 40);
		try {
			await store.ping?.();
			return json({ ok: true, database: true, version });
		} catch (error) {
			errors.add("GET /v1/health", error);
			return json({ ok: false, database: false, version }, 503);
		}
	}

	/** The providers' names, for the "where your messages go" note. */
	async function providerNames() {
		if (gateway) return "ApiDoct, which passes them to the provider of the model,";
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
				"Content-Security-Policy":
					"frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
				"Permissions-Policy": "camera=(), microphone=(), geolocation=()",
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
		const { id, mail, known } = await accounts.find(`clerk-${identity.userId}`, identity.email);
		if (known?.blocked || (!known && (await accounts.wasBlocked(id, mail)))) {
			return json({ error: { message: "This Kite Cloud account is blocked." } }, 403);
		}
		if (!known && !(await settings.get()).signupsOpen) {
			return json(
				{ error: { message: "Kite Cloud is not taking new accounts right now. Try again later." } },
				403,
			);
		}
		if (!known && TEST_ADDRESS.test(identity.email)) {
			return json({ error: { message: "Test addresses cannot make an account. Use your own email." } }, 403);
		}
		if (!known && !joins.allow(request, "join", count(env.JOINS_PER_DAY) || JOINS_PER_DAY)) {
			return json(
				{ error: { message: "Too many new accounts from this connection today. Try again tomorrow." } },
				429,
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
		await accounts.remember(id, mail);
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
		// Approved a moment ago: the account is being written.
		if (!(await store.getUser(pending.userId))) return json({ pending: true, interval: 3 });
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
		if (known?.blocked || (!known && (await accounts.wasBlocked(`gh-${account.id}`)))) {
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
		const mine = planOf(user, current);
		const models = await pool.models();
		const offered = mine.models.length ? models.filter((model) => mine.models.includes(model.id)) : models;
		return json({
			user: { login: user.login },
			plan: { ...mine, models: undefined },
			announcement: current.announcement,
			maintenance: current.maintenance,
			model: offered[0]?.id || "",
			models: offered,
			provider: await providerNames(),
			usage,
			// Counts only; which provider key answered stays on the server.
			recent: (await store.recentUsage(user.id, 20)).map(({ providerId, ...row }) => row),
		});
	}

	async function signedIn(request) {
		const hash = await tokenHash(request);
		return hash ? store.userForSession(hash) : null;
	}
}

/** The route without ids or codes, safe to write to a log. */
function routeName(url) {
	return new URL(url).pathname.replace(/\/(clerk-|gh-|user_)[^/]+/g, "/…");
}

async function tokenHash(request) {
	const match = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "");
	return match ? sha256(match[1]) : "";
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
	headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Content-Encoding, Idempotency-Key");
	headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
	headers.set("Access-Control-Expose-Headers", "X-Kite-Usage, X-Kite-Tokens");
	headers.set("X-Content-Type-Options", "nosniff");
	headers.set("Strict-Transport-Security", "max-age=31536000");
	// Accounts, keys' hints and user lists must not stay in any cache.
	if (!headers.has("Cache-Control")) headers.set("Cache-Control", "no-store");
	return new Response(response.body, { status: response.status, headers });
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
