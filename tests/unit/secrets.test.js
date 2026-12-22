// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The phone's encrypted storage. */
const phone = vi.hoisted(() => ({
	data: {},
	broken: false,
	silent: false,
	slow: 0,
}));
vi.mock("native/secretStore", () => {
	const answer = async (run) => {
		if (phone.silent) return new Promise(() => {});
		if (phone.slow) await new Promise((done) => setTimeout(done, phone.slow));
		if (phone.broken) throw "The phone's secure storage is not available";
		return run();
	};
	return {
		default: {
			read: (names) =>
				answer(() =>
					Object.fromEntries(
						names
							.filter((name) => name in phone.data)
							.map((name) => [name, phone.data[name]]),
					),
				),
			write: (name, value) =>
				answer(() => {
					phone.data[name] = value;
				}),
			remove: (name) =>
				answer(() => {
					delete phone.data[name];
				}),
		},
	};
});
const files = vi.hoisted(() => ({ list: [], deleted: [] }));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		lsDir: async () => files.list,
		delete: async () => files.deleted.push(url),
	}),
}));

const KEYS = "ai.byok.keys";

/** A fresh start of the app. */
async function start() {
	vi.resetModules();
	const { default: secrets } = await import("lib/secrets");
	await secrets.init();
	return secrets;
}

beforeEach(() => {
	localStorage.clear();
	vi.spyOn(console, "warn").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
	Object.assign(phone, {
		data: {},
		broken: false,
		silent: false,
		slow: 0,
	});
	Object.assign(files, { list: [], deleted: [] });
});

describe("secrets", () => {
	it("moves keys of an older version into the encrypted storage", async () => {
		localStorage.setItem(KEYS, '{"openai":"dummy-1"}');
		const secrets = await start();
		expect(secrets.encrypted).toBe(true);
		expect(secrets.get(KEYS)).toBe('{"openai":"dummy-1"}');
		expect(phone.data[KEYS]).toBe('{"openai":"dummy-1"}');
		expect(localStorage.getItem(KEYS)).toBe(null);
		expect((await start()).get(KEYS)).toBe('{"openai":"dummy-1"}');
	});

	it("never writes a secret in plain text once the phone can encrypt", async () => {
		const secrets = await start();
		await secrets.set(KEYS, "dummy-2");
		expect(secrets.get(KEYS)).toBe("dummy-2");
		expect(JSON.stringify({ ...localStorage })).not.toContain("dummy-2");
		await secrets.set(KEYS, null);
		expect(secrets.get(KEYS)).toBe(null);
		expect(KEYS in phone.data).toBe(false);
	});

	it("keeps working on a phone without a Keystore, and encrypts once it can", async () => {
		phone.broken = true;
		const secrets = await start();
		expect(secrets.encrypted).toBe(false);
		await secrets.set(KEYS, "dummy-3");
		expect(secrets.get(KEYS)).toBe("dummy-3");
		phone.broken = false;
		phone.data[KEYS] = "older";
		expect((await start()).get(KEYS)).toBe("dummy-3");
		expect(phone.data[KEYS]).toBe("dummy-3");
		expect(localStorage.getItem(KEYS)).toBe(null);
	});

	it("does not lose a key when saving to the encrypted storage fails", async () => {
		const secrets = await start();
		phone.broken = true;
		await secrets.set(KEYS, "dummy-4");
		expect(secrets.get(KEYS)).toBe("dummy-4");
		phone.broken = false;
		expect((await start()).get(KEYS)).toBe("dummy-4");
	});

	it("does not hang the start when the phone never answers", async () => {
		vi.useFakeTimers();
		phone.silent = true;
		vi.resetModules();
		const { default: secrets } = await import("lib/secrets");
		const ready = secrets.init();
		await vi.advanceTimersByTimeAsync(5000);
		await ready;
		expect(secrets.encrypted).toBe(false);
		vi.useRealTimers();
	});

	it("finds the keys of a slow phone later, and tells the app", async () => {
		vi.useFakeTimers();
		phone.data[KEYS] = '{"openai":"dummy-5"}';
		phone.slow = 6000;
		vi.resetModules();
		const { default: secrets } = await import("lib/secrets");
		const late = vi.fn();
		secrets.onLate(late);
		const ready = secrets.init();
		await vi.advanceTimersByTimeAsync(4500);
		await ready;
		expect(secrets.get(KEYS)).toBe(null);
		await vi.advanceTimersByTimeAsync(2000);
		expect(secrets.get(KEYS)).toBe('{"openai":"dummy-5"}');
		expect(late).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});

	it("adds a key saved meanwhile to the others instead of replacing them", async () => {
		phone.broken = true;
		phone.data[KEYS] = '{"openai":"dummy-6"}';
		const secrets = await start();
		await secrets.set(KEYS, '{"groq":"dummy-7"}');
		phone.broken = false;
		expect(JSON.parse((await start()).get(KEYS))).toEqual({
			openai: "dummy-6",
			groq: "dummy-7",
		});
		expect(localStorage.getItem(KEYS)).toBe(null);
	});

	it("stays signed out when it signed out while the storage was away", async () => {
		const SESSION = "kite.cloud.session";
		phone.broken = true;
		phone.data[SESSION] = '{"token":"dummy-8"}';
		const secrets = await start();
		await secrets.set(SESSION, null);
		expect(secrets.get(SESSION)).toBe(null);
		phone.broken = false;
		expect((await start()).get(SESSION)).toBe(null);
		expect(SESSION in phone.data).toBe(false);
	});

	it("is what the AI keys, developer tokens and cloud session use", async () => {
		vi.resetModules();
		vi.doMock("lib/settings", () => ({
			default: { value: { ai: {} }, update: async () => {} },
		}));
		const { default: secrets } = await import("lib/secrets");
		await secrets.init();
		const { default: aiConfig } = await import("ai/config");
		const { default: vault } = await import("devTools/vault");
		const { default: cloudStore } = await import("ai/cloudStore");
		aiConfig.setKey("openai", "dummy-key");
		vault.setToken("github", "dummy-token");
		cloudStore.saveSession({ token: "dummy-session", login: "x" });
		expect(aiConfig.getKey("openai")).toBe("dummy-key");
		expect(vault.getToken("github")).toBe("dummy-token");
		expect(cloudStore.session("").token).toBe("dummy-session");
		await vi.waitFor(() => expect(Object.keys(phone.data)).toHaveLength(3));
		expect(JSON.stringify({ ...localStorage })).not.toMatch(/dummy-/);
		cloudStore.forgetSession();
		expect(cloudStore.session("")).toBe(null);
	});

	it("removes key files a killed command left behind, and nothing else", async () => {
		globalThis.DATA_STORAGE = "file:///data/";
		const old = Date.now() - 3600_000;
		files.list = [
			`kite-cli-${old}.env`,
			`kite-token-${old}.env`,
			`kite-cli-${Date.now()}.env`,
			".env",
			"settings.json",
			`my-kite-cli-${old}.env`,
		].map((name) => ({ name, url: `file:///data/${name}` }));
		const { default: removeSecretFiles } = await import("lib/secretFiles");
		expect(await removeSecretFiles()).toBe(2);
		expect(files.deleted).toEqual([
			`file:///data/kite-cli-${old}.env`,
			`file:///data/kite-token-${old}.env`,
		]);
	});
});
