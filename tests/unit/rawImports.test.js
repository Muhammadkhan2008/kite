// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const require = createRequire(import.meta.url);

/** Vite reads every file as text; the app's bundler only those it has a rule for. */
it("the bundler can read every file that is imported as text", () => {
	const [{ module }] = require(path.join(root, "rspack.config.js"))({}, {});
	const texts = module.rules.filter(({ type }) => type === "asset/source");
	const isText = (file) =>
		texts.some(
			({ test, resourceQuery }) =>
				test.test(file) && (!resourceQuery || resourceQuery.test("?raw")),
		);
	const files = readdirSync(path.join(root, "src"), { recursive: true });
	const imported = files
		.filter((file) => /\.[jt]sx?$/.test(file))
		.flatMap((file) => {
			const code = readFileSync(path.join(root, "src", file), "utf8");
			return [...code.matchAll(/from "([^"]+)\?raw"/g)].map(([, name]) => name);
		});
	expect(imported.length).toBeGreaterThan(20);
	expect(imported.filter((file) => !isText(file))).toEqual([]);
});
