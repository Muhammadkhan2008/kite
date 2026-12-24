#!/usr/bin/env node
// Packs Kite's own extensions (extensions/kite) into installable zips in
// extensions/dist, which the build copies into the app. Run after changing
// anything in extensions/kite: node dev/scripts/packExtensions.js
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { rspack } = require("@rspack/core");
const JSZip = require("jszip");

const root = path.resolve(__dirname, "../..");
const source = path.join(root, "extensions/kite");
const out = path.join(root, "extensions/dist");
const AUTHOR = { name: "Kite", github: "" };
/** The same content always gives the same zip. */
const DATE = new Date("2026-01-01T00:00:00Z");
/** Versions come from the store catalog, so zip and catalog always agree. */
const VERSIONS = Object.fromEntries(
	JSON.parse(
		fs.readFileSync(path.join(root, "extensions/registry.json"), "utf8"),
	).extensions.map((entry) => [entry.id, entry.version]),
);

module.exports = { bundleTools };

if (require.main === module) {
	main().catch((error) => {
		console.error(error);
		process.exit(1);
	});
}

async function main() {
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(path.join(out, "icons"), { recursive: true });
	const template = read("theme.template.js");
	const themes = JSON.parse(read("themes.json"));
	const tools = JSON.parse(read("tools/tools.json"));

	for (const theme of themes) {
		const id = `kite.theme.${theme.slug.replace(/-/g, "")}`;
		const manifest = pluginJson(id, `${theme.name} Theme`, theme.description);
		const code = template
			.replace("__PLUGIN__", JSON.stringify({ id }))
			.replace(
				"__THEME__",
				JSON.stringify({ ...theme, id: `kite-${theme.slug}` }),
			);
		await pack(
			id,
			manifest,
			code,
			`${theme.description}\n\nChoose it in Settings › Theme › Editor.`,
		);
	}
	const bundles = await bundleTools(tools);
	for (const tool of tools) {
		const manifest = pluginJson(tool.id, tool.name, tool.description);
		await pack(
			tool.id,
			manifest,
			bundles[tool.id],
			`${tool.description}\n\nRun it from the command palette.`,
		);
	}
	console.log(
		`Packed ${themes.length + tools.length} extensions into extensions/dist`,
	);
}

/**
 * One script for each tool, with the parts it shares with the app inside.
 * @returns {Promise<Record<string, string>>} the scripts by extension id
 */
async function bundleTools(tools) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kite-tools-"));
	const loader = {
		loader: "builtin:swc-loader",
		options: { env: { targets: "chrome >= 67" } },
	};
	const compiler = rspack({
		mode: "production",
		context: root,
		target: ["web", "es2018"],
		entry: Object.fromEntries(
			tools.map(({ id, file }) => [id, path.join(source, "tools", file)]),
		),
		output: { path: folder, filename: "[name].js" },
		optimization: { minimize: false },
		performance: { hints: false },
		module: { rules: [{ test: /\.js$/, use: loader }] },
		resolve: {
			modules: [path.join(root, "src")],
			alias: {
				"components/toast": path.join(source, "shared/toast.js"),
			},
		},
	});
	try {
		await new Promise((resolve, reject) => {
			compiler.run((error, stats) => {
				if (error || stats.hasErrors()) {
					reject(error || new Error(stats.toString("errors-only")));
				} else compiler.close(resolve);
			});
		});
		return Object.fromEntries(
			tools.map(({ id }) => [
				id,
				fs.readFileSync(path.join(folder, `${id}.js`), "utf8"),
			]),
		);
	} finally {
		fs.rmSync(folder, { recursive: true });
	}
}

function pluginJson(id, name, description) {
	return {
		id,
		name,
		main: "main.js",
		version: VERSIONS[id] || "1.0.0",
		readme: "readme.md",
		icon: "icon.png",
		files: [],
		price: 0,
		license: "MIT",
		description,
		author: AUTHOR,
	};
}

async function pack(id, manifest, code, readme) {
	const icon = fs.readFileSync(path.join(source, "icons", `${id}.png`));
	const zip = new JSZip();
	const files = {
		"plugin.json": JSON.stringify(manifest, null, 2),
		"main.js": code,
		"readme.md": `# ${manifest.name}\n\n${readme}\n`,
		"icon.png": icon,
	};
	for (const [name, data] of Object.entries(files)) {
		zip.file(name, data, { date: DATE });
	}
	const data = await zip.generateAsync({
		type: "nodebuffer",
		compression: "DEFLATE",
	});
	fs.writeFileSync(path.join(out, `${id}.zip`), data);
	fs.writeFileSync(path.join(out, "icons", `${id}.png`), icon);
}

function read(file) {
	return fs.readFileSync(path.join(source, file), "utf8");
}
