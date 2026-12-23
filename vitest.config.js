import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformAsync } from "@babel/core";
import { configDefaults, defineConfig } from "vitest/config";

const srcDir = fileURLToPath(new URL("./src", import.meta.url));

// Mirror the bundler resolution (rspack `resolve.modules: ["node_modules", "src"]`
// and tsconfig `paths: { "*": ["./src/*"] }`) so unit tests can import app
// modules via bare paths like `utils/version` or `lib/settings`.
const srcAliases = fs
	.readdirSync(srcDir, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => ({
		find: new RegExp(`^${entry.name}(?:/(.*))?$`),
		replacement: `${path.join(srcDir, entry.name)}/$1`,
	}));

export default defineConfig({
	plugins: [appJsx(), templates()],
	resolve: {
		alias: srcAliases,
	},
	test: {
		// Vitest unit tests live ONLY under `tests/`.
		// `src/test/` is Acode's in-app runtime test harness: it runs on-device
		// inside the WebView (launched from the app commands) and depends on
		// Bridge/editorManager globals, so it must never be collected here.
		// Kite Cloud (the server in cloud/) has its own tests next to it.
		include: ["tests/**/*.test.{js,ts}", "cloud/test/**/*.test.js"],
		setupFiles: ["tests/setup.js"],
		exclude: [
			...configDefaults.exclude,
			"src/test/**",
			"platforms/**",
		],
	},
});

/**
 * Compiles the app's JSX (html-tag-js, see .babelrc) so tests can render the
 * real UI. Files without JSX are left alone.
 */
function appJsx() {
	return {
		name: "app-jsx",
		enforce: "pre",
		async transform(code, id) {
			const file = id.split("?")[0];
			if (!file.startsWith(srcDir) || !file.endsWith(".js")) return null;
			if (!/<\/[a-zA-Z]|<[a-zA-Z][^<>]*\/>/.test(code)) return null;
			return transformAsync(code, {
				babelrc: false,
				configFile: false,
				plugins: ["html-tag-js/jsx/jsx-to-tag.js"],
				parserOpts: { plugins: ["jsx"] },
				filename: file,
				sourceMaps: true,
			});
		},
	};
}

/** Templates are plain text, as in the app's bundle. */
function templates() {
	return {
		name: "templates",
		enforce: "pre",
		load(id) {
			if (!id.endsWith(".hbs")) return null;
			return `export default ${JSON.stringify(fs.readFileSync(id, "utf8"))}`;
		},
	};
}
