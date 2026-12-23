// Builds real apps with kite-apk and looks at them with Google's own tools:
//   node tests/apk/check.cjs [folder for the downloads]
// Needs Java 17 or newer, wget, unzip and the Android SDK (ANDROID_HOME).
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cases = require("./cases.cjs");

const CODE = path.join(
	__dirname,
	"../../platforms/android/app/src/main/assets/kite-apk",
);
const PARTS = path.resolve(
	process.argv[2] || path.join(os.tmpdir(), "kite-apk-parts"),
);
const TOOLS = newest(path.join(process.env.ANDROID_HOME, "build-tools"));
const work = fs.mkdtempSync(path.join(os.tmpdir(), "kite-apk-"));
const env = {
	...process.env,
	HOME: work,
	KITE_APK_CODE: CODE,
	KITE_APK_PARTS: PARTS,
};
let failed = 0;

report("setup", () => {
	const { status, output } = kiteApk("setup", "--yes");
	if (status !== 0) throw new Error(output);
});
report("the same tables as aapt2", sameAsGoogle);
for (const kind of ["web", "java"]) {
	report(`a new ${kind} app`, () => {
		const folder = path.join(work, `new ${kind}`);
		kiteApk("new", kind, folder);
		const apk = built(folder);
		const about = tool("aapt2", "dump", "badging", apk);
		for (const part of [
			`package: name='com.example.new${kind}'`,
			"launchable-activity:",
			"targetSdkVersion:'36'",
		]) {
			if (!about.includes(part))
				throw new Error(`${part} is missing in ${about}`);
		}
	});
}
report("says what the WebView of an older phone does not have", () => {
	const folder = path.join(work, "new web");
	const page = path.join(folder, "more.js");
	const quiet = kiteApk("build", folder).output;
	fs.writeFileSync(
		page,
		"// list\nlist.replaceChildren();\nconst id = crypto.randomUUID?.();\n",
	);
	const { output } = kiteApk("build", folder);
	fs.unlinkSync(page);
	if (
		quiet.includes("Older phones") ||
		!/more\.js:2 +replaceChildren\(\) needs WebView 86/.test(output) ||
		output.includes("randomUUID")
	)
		throw new Error(`${quiet}\n${output}`);
});
report("the app that Kite's agent wrote fits older phones", () => {
	const folder = path.join(work, "Kharcha");
	fs.cpSync(path.join(__dirname, "../../examples/kharcha/app"), folder, {
		recursive: true,
	});
	const { status, output } = kiteApk("build", folder);
	if (status !== 0 || output.includes("Older phones")) throw new Error(output);
});
report("the same key signs an update", () => {
	const folder = path.join(work, "new web");
	const signer = () =>
		tool("apksigner", "verify", "--print-certs", built(folder));
	if (signer() !== signer())
		throw new Error("another key signed the second build");
});
for (const [name, files, expected] of cases) {
	report(`refuses ${name}`, () => {
		const folder = path.join(work, name);
		fs.mkdirSync(folder);
		for (const [file, text] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
			fs.writeFileSync(path.join(folder, file), text);
		}
		const { status, output } = kiteApk("build", folder);
		if (status !== 1 || !expected.test(output) || /\tat /.test(output)) {
			throw new Error(`exit ${status}: ${output}`);
		}
	});
}
fs.rmSync(work, { recursive: true });
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);

function report(name, check) {
	const start = Date.now();
	try {
		check();
		console.log(`PASS  ${name} (${Date.now() - start} ms)`);
	} catch (error) {
		failed++;
		console.log(`FAIL  ${name}\n${error.message}`);
	}
}

/** Every resource and every XML file, except how the numbers were given out. */
function sameAsGoogle() {
	const folder = path.join(work, "sample");
	fs.cpSync(path.join(__dirname, "sample"), folder, { recursive: true });
	const ours = built(folder);
	const theirs = path.join(work, "google.apk");
	const compiled = path.join(work, "google.zip");
	tool("aapt2", "compile", "--dir", path.join(folder, "res"), "-o", compiled);
	tool(
		"aapt2",
		"link",
		"-o",
		theirs,
		"--manifest",
		path.join(folder, "AndroidManifest.xml"),
		"-I",
		path.join(PARTS, "android.jar"),
		"--no-version-vectors",
		compiled,
	);
	for (const file of [
		null,
		"AndroidManifest.xml",
		"res/layout/main.xml",
		"res/menu/top.xml",
		"res/drawable/icon.xml",
	]) {
		const [mine, googles] = [ours, theirs].map((apk) => describe(apk, file));
		const other = googles.filter((line) => !mine.includes(line));
		const more = mine.filter((line) => !googles.includes(line));
		if (other.length || more.length) {
			throw new Error(
				`${file || "resources"}\naapt2:    ${other.join("\n")}\nkite-apk: ${more.join("\n")}`,
			);
		}
	}
}

function describe(apk, file) {
	const text = file
		? tool("aapt2", "dump", "xmltree", "--file", file, apk)
		: tool("aapt2", "dump", "resources", apk);
	return text
		.replace(/ \(line=\d+\)/g, "")
		.replace(/0x7f[0-9a-f]{6}/g, "ID")
		.replace(/ PUBLIC$/gm, "")
		.replace(/^( +type \w+) id=\w+/gm, "$1")
		.replaceAll('"com.example.demo.MainActivity"', '".MainActivity"')
		.split("\n");
}

function built(folder) {
	const { status, output } = kiteApk("build", folder);
	if (status !== 0) throw new Error(output);
	const apk = /^Ready\s+(.+\.apk)/m.exec(output)[1];
	tool("zipalign", "-c", "-P", "16", "4", apk);
	tool("apksigner", "verify", "-Werr", apk);
	return apk;
}

function kiteApk(...words) {
	const { status, stdout, stderr } = spawnSync(
		"bash",
		[path.join(CODE, "kite-apk.sh"), ...words],
		{ env, encoding: "utf8" },
	);
	return { status, output: stdout + stderr };
}

function tool(name, ...words) {
	return execFileSync(path.join(TOOLS, name), words, {
		env,
		encoding: "utf8",
		stdio: "pipe",
	});
}

function newest(folder) {
	const versions = fs
		.readdirSync(folder)
		.filter((name) => /^[\d.]+$/.test(name));
	versions.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
	return path.join(folder, versions.at(-1));
}
