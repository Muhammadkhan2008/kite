import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTransport } from "../../src/native/bridge";

/** The phone's side: SecretStore.kt gives its key once per page. */
function phone() {
	const kept = { "ai.byok.keys": "sk-secret" };
	let key;
	const actions = {
		read: (names) =>
			Object.fromEntries(names.map((name) => [name, kept[name]])),
		write: (name, value) => {
			kept[name] = value;
		},
		remove: (name) => {
			delete kept[name];
		},
	};
	const transport = createTransport((service, action, args, id) => {
		const [given, ...rest] = JSON.parse(args);
		const reply = (status, data) =>
			queueMicrotask(() => transport.receive({ id, status, data }));
		if (action === "open") {
			if (key) return reply(2, "Already open");
			key = "page-key";
			return reply(1, key);
		}
		if (given !== key) return reply(2, "Only Kite itself");
		return reply(1, actions[action](...rest));
	});
	return { kept, transport };
}

describe("the secure storage and extensions", () => {
	let kept;
	let store;
	beforeEach(async () => {
		vi.resetModules();
		const fake = phone();
		kept = fake.kept;
		vi.stubGlobal("Bridge", { exec: fake.transport.exec });
		({ default: store } = await import("native/secretStore"));
	});

	it("works for Kite, which asks first", async () => {
		expect(await store.read(["ai.byok.keys"])).toEqual({
			"ai.byok.keys": "sk-secret",
		});
		await store.write("kite.cloud.session", "token");
		await store.remove("ai.byok.keys");
		expect(kept).toEqual({ "kite.cloud.session": "token" });
	});

	it("gives an extension that calls the bridge nothing", async () => {
		await store.read(["ai.byok.keys"]);
		const call = (action, args) =>
			new Promise((resolve, reject) =>
				Bridge.exec(resolve, reject, "SecretStore", action, args),
			);
		await expect(call("open", [])).rejects.toBe("Already open");
		for (const args of [
			[["ai.byok.keys"]],
			["", ["ai.byok.keys"]],
			[null, ["ai.byok.keys"]],
		])
			await expect(call("read", args)).rejects.toBe("Only Kite itself");
		await expect(
			call("write", ["guess", "kite.cloud.session", "x"]),
		).rejects.toBe("Only Kite itself");
	});

	it("does not show its key to a replaced JSON.stringify", async () => {
		await store.read(["ai.byok.keys"]);
		const seen = [];
		const original = JSON.stringify;
		JSON.stringify = (value, ...rest) => {
			seen.push(value);
			return original(value, ...rest);
		};
		try {
			await store.write("kite.cloud.session", "token");
		} finally {
			JSON.stringify = original;
		}
		expect(seen).toEqual([]);
	});
});
