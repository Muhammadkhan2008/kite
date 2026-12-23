import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

const STYLES = path.resolve("src");

// `local()` makes the WebView look at the phone's fonts. It opens those of
// Google Play services and never lets go, and Android then ends Kite whenever
// Play services restarts, for example for an update.
test("Kite's styles never ask for a font of the phone", () => {
	const asking = fs
		.readdirSync(STYLES, { recursive: true })
		.filter((file) => /\.(s?css|jsx?|tsx?)$/.test(file))
		.filter((file) =>
			/\bsrc:[^;]*\blocal\(/.test(
				fs.readFileSync(path.join(STYLES, file), "utf8"),
			),
		);
	expect(asking).toEqual([]);
});
