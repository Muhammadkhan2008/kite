#!/usr/bin/env node
/**
 * Prints the CHANGELOG.md section of one version (release notes), or with
 * --manifest the release/update.json the in-app updater reads:
 *
 *   node dev/scripts/release-notes.js 1.7.0
 *   node dev/scripts/release-notes.js 1.7.0 --manifest <versionCode> <sha256> <size> <apkUrl>
 */
const fs = require("node:fs");
const path = require("node:path");

const [version, flag, code, sha256, size, url] = process.argv.slice(2);
if (!version) {
	console.error(
		"Usage: release-notes.js <version> [--manifest code sha256 size url]",
	);
	process.exit(2);
}

const changelog = fs.readFileSync(
	path.join(__dirname, "../../CHANGELOG.md"),
	"utf8",
);
const notes = section(changelog, version);

if (flag === "--manifest") {
	if (!/^\d+$/.test(code || "") || !/^[0-9a-f]{64}$/.test(sha256 || "")) {
		console.error("versionCode and sha256 are required");
		process.exit(2);
	}
	const summary = notes.split("\n").find((line) => line.trim()) || "";
	process.stdout.write(
		`${JSON.stringify(
			{
				version,
				versionCode: Number(code),
				notes: summary.trim(),
				apk: { url, sha256, size: Number(size) },
			},
			null,
			2,
		)}\n`,
	);
} else {
	process.stdout.write(notes || `Kite ${version}`);
}

/** The text under "## v<version>" up to the next "## " heading. */
function section(text, wanted) {
	const lines = text.split("\n");
	const start = lines.findIndex((line) => line.trim() === `## v${wanted}`);
	if (start < 0) return "";
	const rest = lines.slice(start + 1);
	const end = rest.findIndex((line) => line.startsWith("## "));
	return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}
