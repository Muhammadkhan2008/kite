#!/usr/bin/env node
// Packs Kite's own extensions (extensions/kite) into installable zips in
// extensions/dist, which the build copies into the app. Run after changing
// anything in extensions/kite: node dev/scripts/packExtensions.js
const fs = require("node:fs");
const path = require("node:path");
const JSZip = require("jszip");

const root = path.resolve(__dirname, "../..");
const source = path.join(root, "extensions/kite");
const out = path.join(root, "extensions/dist");
const AUTHOR = { name: "Kite", github: "" };
/** Versions come from the store catalog, so zip and catalog always agree. */
const VERSIONS = Object.fromEntries(
	JSON.parse(
		fs.readFileSync(path.join(root, "extensions/registry.json"), "utf8"),
	).extensions.map((entry) => [entry.id, entry.version]),
);

main().catch((error) => {
	console.error(error);
	process.exit(1);
});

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
			`${theme.description}\n\nSelect it in Settings → Editor → Theme.`,
		);
	}
	for (const tool of tools) {
		const manifest = pluginJson(tool.id, tool.name, tool.description);
		await pack(
			tool.id,
			manifest,
			read(`tools/${tool.file}`),
			`${tool.description}\n\nRun it from the command palette.`,
		);
	}
	console.log(
		`Packed ${themes.length + tools.length} extensions into extensions/dist`,
	);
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
	zip.file("plugin.json", JSON.stringify(manifest, null, 2));
	zip.file("main.js", code);
	zip.file("readme.md", `# ${manifest.name}\n\n${readme}\n`);
	zip.file("icon.png", icon);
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
