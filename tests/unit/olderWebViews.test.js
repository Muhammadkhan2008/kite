import { globSync, readFileSync } from "node:fs";
import postcss from "postcss";
import { expect, it } from "vitest";
import colorMixSupports from "../../utils/postcss/colorMixSupports";
import longhands from "../../utils/postcss/longhands";

const build = (css) =>
	postcss([longhands, colorMixSupports])
		.process(css, { from: undefined })
		.css.replace(/\s+/g, " ")
		.trim();

it.each([
	["inset: 0", "top: 0; right: 0; bottom: 0; left: 0"],
	["inset: auto 0 0", "top: auto; right: 0; bottom: 0; left: 0"],
	["inset: 1px 2px", "top: 1px; right: 2px; bottom: 1px; left: 2px"],
	["inset-inline: 0", "left: 0; right: 0"],
	["inset-inline-end: calc(20px + 1em)", "right: calc(20px + 1em)"],
	["margin-inline: -16px", "margin-left: -16px; margin-right: -16px"],
	["padding-block: 2px 4px", "padding-top: 2px; padding-bottom: 4px"],
	[
		"padding-inline: max(env(safe-area-inset-left), 2px) 0",
		"padding-left: max(env(safe-area-inset-left), 2px); padding-right: 0",
	],
	["padding: 1px 2px", "padding: 1px 2px"],
	[
		"inset: 0 !important",
		"top: 0 !important; right: 0 !important; bottom: 0 !important; left: 0 !important",
	],
])("%s is written as %s", (short, long) => {
	expect(build(`a { ${short} }`)).toBe(`a { ${long} }`);
});

/** The browser's own, so core-js does not bring them to a WebView 83. */
const TOO_NEW =
	/\.throwIfAborted\(|AbortSignal\.(any|timeout)\(|\.setHTML|\.getHTML\(|\.showPicker\(|new (CompressionStream|DecompressionStream|CloseWatcher)\(|\.togglePopover\(/;

it("uses no browser function that an old WebView does not have", () => {
	const files = globSync("src/**/*.{js,ts}");
	expect(files.length).toBeGreaterThan(500);
	expect(
		files.filter((file) => TOO_NEW.test(readFileSync(file, "utf8"))),
	).toEqual([]);
});

it("gives a WebView that cannot mix colours the plain value", () => {
	const mixed = "color-mix(in srgb, red 50%, blue)";
	const [plain, other] = build(`a { --x: red; --x: ${mixed}; }`).split(
		"@supports",
	);
	expect(plain).toBe("a { --x: red; }");
	expect(other).toContain(`--x: ${mixed}`);
	// Nothing plain to show: it stays, others may have a value for that case.
	expect(build(`a { --x: ${mixed}; }`)).toBe(`a { --x: ${mixed}; }`);
});
