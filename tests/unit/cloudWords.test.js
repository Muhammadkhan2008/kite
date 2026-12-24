import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file) =>
	readFileSync(path.resolve(__dirname, "../..", file), "utf8");

describe("what the app says about Kite Cloud", () => {
	it("says Coming soon only in a build without a server", () => {
		expect(read("src/lib/brand.js")).toMatch(/cloudUrl: "https:\/\//);
		expect(read("src/pages/welcome/welcome.js")).toMatch(
			/!cloud\.isAvailable\(\) && \(\s*<span className="soon-badge">/,
		);
		expect(read("src/pages/profile/account.js")).toMatch(
			/if \(!cloud\.isAvailable\(\)\) return comingSoon\(\)/,
		);
		expect(read("src/settings/mainSettings.js")).toMatch(
			/cloud\.isAvailable\(\)\s*\? "[^"]+"\s*: "Coming soon"/,
		);
		for (const file of ["faqData", "guideData"]) {
			expect(read(`src/pages/faqs/${file}.js`)).not.toMatch(/coming soon/i);
		}
		expect(read("README.md")).not.toMatch(/coming soon/i);
	});

	it("promises nothing the service does not do", () => {
		for (const file of ["welcome/welcome.js", "profile/account.js"]) {
			expect(read(`src/pages/${file}`)).not.toMatch(
				/synced tasks|bigger models|CLIs in the cloud/i,
			);
		}
	});
});
