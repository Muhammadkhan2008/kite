import {
	flag,
	maybe,
	name,
	names,
	oneOf,
	option,
	path,
	paths,
	raw,
	sh,
	shell,
	text,
	tool,
} from "./kit";

const NPM = { needs: "npm", timeout: 600 };
const IN = path("Folder with package.json", ".");
const EXTRA = maybe(shell("More arguments, one after the other as in a shell"));

/** Runs in the folder of the package. */
const npm = (toolName, description, params, command, options) =>
	tool(
		toolName,
		description,
		{ ...params, folder: IN },
		(args) => sh`cd ${args.folder} && ${command(args)}`,
		{ ...NPM, ...options },
	);
/** A checker or a builder of the project, or the newest one. */
const npx = (program, ...rest) =>
	sh`npx --yes ${program} ${raw(rest.map(String).filter(Boolean).join(" "))}`;

export default [
	npm(
		"npm_install",
		"Install the packages of package.json",
		{},
		() => sh`npm install --no-fund`,
	),
	npm(
		"npm_clean_install",
		"Install exactly what package-lock.json says, from scratch",
		{},
		() => sh`npm ci --no-fund`,
	),
	npm(
		"npm_add",
		"Add packages to the project",
		{
			packages: names("Like react or lodash@4"),
			dev: maybe(flag("Only for development")),
		},
		({ packages, dev }) =>
			sh`npm install --no-fund ${option("--save-dev", dev)} -- ${packages}`,
		{ words: "dependency" },
	),
	npm(
		"npm_remove",
		"Remove packages from the project",
		{ packages: names("Packages") },
		({ packages }) => sh`npm uninstall --no-fund -- ${packages}`,
		{ words: "uninstall dependency" },
	),
	npm(
		"npm_update",
		"Update packages as far as package.json allows",
		{ packages: maybe(names("Only these")) },
		({ packages }) => sh`npm update --no-fund -- ${packages}`,
	),
	npm(
		"npm_outdated",
		"Packages with a newer version",
		{},
		() => sh`npm outdated || true`,
	),
	npm(
		"npm_audit",
		"Known security problems of the packages",
		{},
		() => sh`npm audit || true`,
		{ words: "vulnerabilities" },
	),
	npm(
		"npm_audit_fix",
		"Update packages with security problems",
		{},
		() => sh`npm audit fix --no-fund`,
	),
	npm(
		"npm_scripts",
		"The scripts in package.json",
		{},
		() =>
			sh`node -p ${'Object.entries(JSON.parse(require("fs").readFileSync("package.json", "utf8")).scripts || {}).map(([k, v]) => k + ": " + v).join("\\n") || "No scripts"'}`,
		{ needs: "node" },
	),
	npm(
		"npm_run",
		"Run a script of package.json that ends by itself",
		{ script: name("Its name"), more: EXTRA },
		({ script, more }) =>
			sh`npm run ${script} ${more ? raw(`-- ${more}`) : ""}`,
	),
	npm(
		"npm_test",
		"Run the project's tests",
		{ more: EXTRA },
		({ more }) => sh`CI=1 npm test ${more ? raw(`-- ${more}`) : ""}`,
	),
	npm("npm_build", "Build the project", {}, () => sh`npm run build`),
	npm(
		"npm_list",
		"Installed packages and their versions",
		{},
		() => sh`npm ls --depth=0 || true`,
	),
	npm(
		"npm_why",
		"Why a package is installed",
		{ package: name("The package") },
		(args) => sh`npm explain ${args.package}`,
	),
	npm(
		"npm_view",
		"Newest version, licence and other facts of a package",
		{ package: name("The package") },
		(args) => sh`npm view ${args.package}`,
		{ words: "info registry" },
	),
	npm(
		"npm_search",
		"Find packages",
		{ query: text("Words") },
		({ query }) => sh`npm search -- ${query} | head -n 30`,
	),
	npm(
		"npm_init",
		"Make a package.json",
		{ type: oneOf(["module", "commonjs"], "Kind of modules", "module") },
		({ type }) => sh`npm init -y && npm pkg set type=${type}`,
	),
	npm(
		"npm_set",
		"Change a field of package.json, such as scripts.dev",
		{ key: name("Field"), value: text("Value") },
		({ key, value }) => sh`npm pkg set ${`${key}=${value}`}`,
	),
	npm(
		"npm_version",
		"Raise the version of the package",
		{ part: oneOf(["patch", "minor", "major"], "Which part", "patch") },
		({ part }) => sh`npm version ${part} --no-git-tag-version`,
	),
	npm("npm_pack", "What would be published, as a file", {}, () => sh`npm pack`),
	npm(
		"npm_publish_check",
		"Try publishing without doing it",
		{},
		() => sh`npm publish --dry-run`,
	),
	npm(
		"npm_cache_clean",
		"Empty npm's cache when it is broken or big",
		{},
		() => sh`npm cache clean --force`,
	),
	npm(
		"npx_run",
		"Run a program from npm that ends by itself",
		{ program: name("Like cowsay or prettier@3"), more: EXTRA },
		({ program, more }) => npx(program, more || ""),
	),
	npm(
		"yarn_install",
		"Install the packages with Yarn",
		{},
		() => sh`yarn install`,
		{ needs: "yarn" },
	),
	npm(
		"pnpm_install",
		"Install the packages with pnpm",
		{},
		() => sh`pnpm install`,
		{ needs: "pnpm" },
	),
	npm(
		"node_versions",
		"Versions of Node and npm",
		{},
		() => sh`node -v && npm -v`,
	),
	npm(
		"node_run",
		"Run a JavaScript file that ends by itself",
		{ file: path("The file, from that folder"), more: EXTRA },
		({ file, more }) => sh`node ${file} ${raw(more || "")}`,
		{ needs: "node" },
	),
	npm(
		"node_eval",
		"Run a few lines of JavaScript",
		{ code: text("The code; print with console.log") },
		({ code }) => sh`node -e ${code}`,
		{ needs: "node" },
	),
	npm(
		"node_check",
		"Whether JavaScript files have a syntax error",
		{ files: paths("Files, from that folder") },
		({ files }) =>
			sh`for f in ${files}; do node --check "$f" && echo "ok $f"; done`,
		{ needs: "node", words: "lint" },
	),
	npm(
		"tsc_check",
		"TypeScript errors of the project",
		{},
		() => npx("--package=typescript", "tsc --noEmit --pretty false"),
		{ words: "types typecheck" },
	),
	npm(
		"eslint_check",
		"Mistakes that ESLint finds",
		{ files: paths("Files", ["."]), fix: maybe(flag("Repair what it can")) },
		({ files, fix }) => npx("eslint", option("--fix", fix), sh`-- ${files}`),
		{ words: "lint" },
	),
	npm(
		"prettier_format",
		"Format code with Prettier",
		{
			files: paths("Files", ["."]),
			only_check: maybe(flag("Only say which files are not neat")),
		},
		({ files, only_check }) =>
			npx("prettier", only_check ? "--check" : "--write", sh`-- ${files}`),
		{ words: "pretty style" },
	),
	npm(
		"biome_check",
		"Mistakes and format with Biome",
		{ files: paths("Files", ["."]), fix: maybe(flag("Repair what it can")) },
		({ files, fix }) =>
			npx("@biomejs/biome", "check", option("--write", fix), sh`-- ${files}`),
		{ words: "lint format" },
	),
	npm(
		"vitest_run",
		"Run tests with Vitest",
		{ files: maybe(names("Only these files or names")) },
		({ files }) => npx("vitest", "run", sh`${files}`),
		{ words: "test unit" },
	),
	npm(
		"jest_run",
		"Run tests with Jest",
		{ files: maybe(names("Only these files or names")) },
		({ files }) => npx("jest", "--ci", sh`${files}`),
		{ words: "test unit" },
	),
	npm(
		"vite_create",
		"Start a new web app with Vite",
		{
			project: name("Name of the new folder"),
			template: oneOf(
				[
					"react",
					"react-ts",
					"vue",
					"vue-ts",
					"svelte",
					"svelte-ts",
					"vanilla",
					"vanilla-ts",
					"preact",
					"lit",
				],
				"Kind",
				"react",
			),
		},
		({ project, template }) =>
			sh`npm create --yes vite@latest ${project} -- --template ${template} --no-interactive < /dev/null && cd ${project} && npm install --no-fund`,
		{ words: "react vue svelte scaffold new project" },
	),
	npm(
		"next_create",
		"Start a new Next.js app",
		{ project: name("Name of the new folder") },
		({ project }) => npx("create-next-app@latest", sh`${project} --yes`),
		{ words: "react scaffold" },
	),
	npm(
		"express_create",
		"Start a small Express backend with a health check",
		{ project: path("New folder"), port: name("Port", "3000") },
		({ project, port }) =>
			sh`mkdir ${project} && cd ${project} && npm init -y > /dev/null && npm pkg set type=module scripts.start=${"node server.js"} && npm install --no-fund express && printf '%s' ${expressApp(port)} > server.js && node --check server.js && ls`,
		{ words: "api server node scaffold" },
	),
	npm(
		"prisma_step",
		"Prisma: make the client, apply or show migrations",
		{
			step: oneOf(
				[
					"generate",
					"validate",
					"migrate deploy",
					"migrate status",
					"db push",
					"db pull",
				],
				"What to do",
			),
		},
		({ step }) => npx("prisma", step),
		{ words: "database orm" },
	),
	npm(
		"bundle_size",
		"How big the built files are, plain and compressed",
		{ built: path("Folder with the built files", "dist") },
		({ built }) =>
			sh`find ${built} -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' \) | while IFS= read -r f; do printf '%9s %9s  %s\n' "$(wc -c < "$f")" "$(gzip -9c "$f" | wc -c)" "$f"; done | sort -rn | head -n 50`,
		{ needs: undefined, words: "bytes gzip" },
	),
	npm(
		"pm2_run",
		"Keep a Node app running on the server with pm2, or look at it",
		{
			step: oneOf(
				["start", "restart", "stop", "delete", "logs", "list", "save"],
				"What to do",
			),
			app: maybe(name("File to start, or name of the app")),
		},
		({ step, app }) =>
			npx(
				"pm2",
				step,
				sh`${app}`,
				step === "logs" ? "--nostream --lines 80" : "",
			),
		{ on: "vm", words: "process daemon production" },
	),
];

function expressApp(port) {
	return `import express from "express";

const app = express();
app.use(express.json());

app.get("/health", (req, res) => res.json({ ok: true }));

const port = Number(process.env.PORT) || ${Number(port) || 3000};
app.listen(port, "0.0.0.0", () => console.log(\`http://localhost:\${port}\`));
`;
}
