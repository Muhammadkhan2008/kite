const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TEXT = /^(licen[cs]e|copying|notice)/i;

/**
 * The licence of every npm package the app may contain (all packages that
 * are not only for development), for the notices shipped in the APK.
 * @returns {string}
 */
module.exports = function webLicenses() {
	const { packages } = JSON.parse(
		fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8"),
	);
	const seen = new Set();
	const sections = [];
	for (const [folder, info] of Object.entries(packages)) {
		if (!folder || info.dev || info.devOptional || info.link) continue;
		const name = folder.split("node_modules/").pop();
		if (seen.has(`${name}@${info.version}`)) continue;
		seen.add(`${name}@${info.version}`);
		sections.push(section(name, info, path.join(ROOT, folder)));
	}
	return `${sections.sort().join("\n\n")}\n`;
};

function section(name, info, folder) {
	const files = fs.existsSync(folder)
		? fs.readdirSync(folder).filter((file) => TEXT.test(file))
		: [];
	const texts = files
		.map((file) => path.join(folder, file))
		.filter((file) => fs.statSync(file).isFile())
		.map((file) => fs.readFileSync(file, "utf8").trim());
	const line = "=".repeat(60);
	return [
		line,
		`${name} ${info.version} (${info.license || "see its package"})`,
		line,
		...texts,
	].join("\n");
}
