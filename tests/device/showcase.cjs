// Pictures of Kite at work, on a connected emulator:
//   node tests/device/showcase.cjs <Kite.apk> <output folder>
// The agent's answers are a recorded run with a real model. Everything else
// happens for real: files, commands, the APK.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { answer, ask, closeAll, dismiss } = require("./app.cjs");
const device = require("./device.cjs");
const { type, content } = require("./shell.cjs");
const { js, sh, sleep, until } = device;

const [apk, out] = process.argv.slice(2);
const RECORDED = path.join(__dirname, "showcase/habits.jsonl");
const MODEL = "gpt-6.3-astra";
const PROJECT = "/sdcard/Projects/Kharcha";
const HABITS = "/sdcard/Projects/Habits";
const urlOf = (folder) => folder.replace("/sdcard", "file:///storage/emulated/0");
const TASK = fs
	.readFileSync(path.join(__dirname, "showcase/task.txt"), "utf8")
	.trim();
const kite = { ...device, dir: "/sdcard/Kite-check", apk, facts: {} };
let shots = 0;

main().catch((error) => {
	console.error(error);
	process.exit(1);
});

async function main() {
	fs.mkdirSync(out, { recursive: true });
	const server = fs.existsSync(RECORDED) && replay();
	kite.shot = shot;
	await require("./checks/start.cjs")[0].run(kite);
	await dismiss(js);
	await closeAll(js);
	quietStatusBar();
	sh(`mkdir -p ${HABITS}`);
	device.adb(["push", path.join(__dirname, "../../examples/kharcha/app"), PROJECT]);
	const scenes = { home, terminal, preview, editor, app, git, store };
	if (server) scenes.agent = agent;
	const failed = [];
	for (const [name, scene] of Object.entries(scenes)) {
		try {
			await scene();
			console.log("done", name);
		} catch (error) {
			failed.push(name);
			console.log("FAILED", name, String(error.stack || error).slice(0, 900));
			shot(`failed-${name}`);
			await front();
			await closeAll(js).catch(() => {});
		}
	}
	if (server) server.close();
	device.disconnect();
	fs.writeFileSync(
		path.join(out, "results.json"),
		JSON.stringify({ facts: kite.facts, failed }, null, "\t"),
	);
}

async function home() {
	await theme("Kite Light");
	shot("home-light");
	await theme("Kite");
	shot("home-dark");
	await theme("Kite Light");
}

async function terminal() {
	await project(PROJECT);
	await js("acode.exec('toggle-terminal-panel'); return 1");
	await until(
		() => js("!!$('.kite-terminal-panel .xterm')").catch(() => false),
		420000,
	);
	await sleep(4000);
	const log = "/sdcard/Kite-check/setup.txt";
	await type(
		kite,
		`(apk add nodejs python3 git; kite-apk setup --yes; echo end) > ${log} 2>&1`,
	);
	await content(kite, log, 600000);
	await panel(false);
}

async function agent() {
	await project(HABITS);
	await setProvider();
	await theme("Kite");
	await ask(js, TASK);
	await js("$('.ai-input').blur(); return 1");
	let asked = 0;
	for (let i = 0; i < 400; i++) {
		const state = await js(
			`return { ask: !!$(".tool-card.approval .allow"), busy: !!$(".ai-send .stop") };`,
		);
		if (state.ask) {
			await sleep(700);
			if (++asked < 4) shot("agent-asks");
			await js("$('.tool-card.approval .allow').click(); return 1");
		}
		if (replay.left === 0 && !state.busy) break;
		if (i === 6 || i === 14) shot("agent-works");
		await sleep(1000);
	}
	await sleep(4000);
	shot("agent-done-dark");
	await js("$('.ai-messages').scrollTop = 0; await sleep(600); return 1");
	shot("agent-start-dark");
	await theme("Kite Light");
	shot("agent-start-light");
	await js(
		"const box = $('.ai-messages'); box.scrollTop = box.scrollHeight; await sleep(600); return 1",
	);
	shot("agent-done-light");
	console.log(sh(`ls -la ${HABITS}`));
	await js("acode.exec('toggle-sidebar'); await sleep(900); return 1");
}

async function preview() {
	await open("index.html");
	await js("acode.exec('run'); await sleep(7000); return 1");
	shot("preview");
	sh("input keyevent 4");
	await sleep(1500);
}

async function editor() {
	await open("app.js");
	await js(
		"document.activeElement?.blur(); await sleep(1500); return 1",
	);
	shot("editor-light");
	await theme("Kite");
	shot("editor-dark");
	await panel(true);
	await sleep(1500);
	await type(kite, "clear");
	await type(
		kite,
		"cat /etc/alpine-release; node --version; python3 --version; ls; node --check app.js && echo fine",
	);
	await sleep(5000);
	await js("document.activeElement?.blur(); return 1");
	await sleep(1500);
	shot("terminal-dark");
	await panel(false);
}

async function app() {
	const done = "/sdcard/Kite-check/built.txt";
	await panel(true);
	await type(kite, "clear");
	await type(kite, `kite-apk build ${PROJECT} && echo built > ${done}`);
	await until(() => sh(`cat ${done} 2>/dev/null || true`), 180000);
	await js("document.activeElement?.blur(); return 1");
	await sleep(1500);
	shot("apk-built");
	const file = `${PROJECT}/build/Kharcha-1.0.1.apk`;
	console.log(sh(`cat ${file} | pm install -r -S $(stat -c %s ${file})`));
	sh("am start -W -n app.kharcha.offline/.MainActivity");
	await sleep(3500);
	shot("apk-open");
	await front();
	await panel(false);
}

async function git() {
	const log = "/sdcard/Kite-check/git.txt";
	await panel(true);
	await type(
		kite,
		`(cd ${PROJECT} && git init -b main; git config user.name Kite; git config user.email kite@example.com; git add -A; git commit -m "Kharcha, an expense tracker"; echo end) > ${log} 2>&1`,
	);
	await content(kite, log, 60000);
	await panel(false);
	sh(`echo 'body { letter-spacing: 0; }' >> ${PROJECT}/style.css`);
	sh(`echo '# Kharcha' > ${PROJECT}/README.md`);
	await js(
		`acode.exec("toggle-sidebar"); await sleep(700);
		$('.app-icons-container [title="Source control"]').click();
		await until(() => $(".sc-file .sc-open"), 40000);
		await sleep(1000);
		return 1`,
	);
	shot("git-dark");
}

async function store() {
	await js(
		`acode.require("sidebarApps").open?.("extensions");
		await until(() => $(".ext-header")?.offsetParent, 10000);
		await sleep(3500);
		return 1;`,
	);
	shot("store-dark");
	await theme("Kite Light");
	shot("store-light");
	await js("acode.exec('toggle-sidebar'); await sleep(700); return 1");
	await js(
		"acode.exec('open', 'builtin-extensions'); await sleep(1500); return 1",
	);
	shot("extensions-light");
	await theme("Kite");
	shot("extensions-dark");
	await closeAll(js);
}

/** Gives the recorded answers in their order, as the provider did. */
function replay() {
	const answers = fs
		.readFileSync(RECORDED, "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	replay.left = answers.length;
	const server = http.createServer(async (request, response) => {
		for await (const _ of request);
		response.writeHead(200, { "content-type": "application/json" });
		if (request.url.endsWith("/models"))
			return response.end(JSON.stringify({ data: [{ id: MODEL }] }));
		await sleep(2500);
		response.end(answers[answers.length - replay.left] || answers.at(-1));
		if (replay.left) replay.left--;
	});
	server.listen(8791, "0.0.0.0");
	return server;
}

async function setProvider() {
	await js(
		"const ai = acode.require('settings').value.ai; ai.provider = 'custom'; await acode.require('settings').update(false); acode.exec('open', 'ai-settings'); await sleep(1500); return 1",
	);
	await row("Endpoint URL");
	await answer(js, "http://10.0.2.2:8791/v1");
	await row("Custom (OpenAI-compatible) API key");
	await answer(js, "recorded-answers");
	await row("Model");
	await js(
		`const option = await until(() => $$("li, .tile").find((it) => it.offsetParent && it.innerText.trim() === data), 15000);
		option.click();
		await sleep(900);
		return 1;`,
		MODEL,
	);
	await closeAll(js);
}

async function row(name) {
	await js(
		`const item = await until(() => $$(".list-item").reverse().find((it) => it.offsetParent && it.innerText.trim().startsWith(data)), 10000);
		item.scrollIntoView({ block: "center" });
		item.click();
		await sleep(900);
		return 1;`,
		name,
	);
}

/** Makes this the only open folder. */
async function project(folder) {
	await js(
		`for (const it of [...addedFolder]) it.remove?.();
		await acode.require("openfolder")(data, { name: data.split("/").pop() });
		localStorage.removeItem("kite.project");
		await sleep(1500);
		return 1`,
		urlOf(folder),
	);
}

async function open(name) {
	await js(
		`await acode.require("openFile")(data, { render: true });
		await until(() => editorManager.activeFile.loaded, 20000);
		await sleep(1500);
		return 1`,
		`${urlOf(PROJECT)}/${name}`,
	);
}

async function theme(name) {
	await js(
		`const press = async (selector, text) => {
			const item = await until(() => $$(selector).find((it) => it.offsetParent && (it.querySelector(".text") || it).innerText.trim() === text), 10000);
			item.scrollIntoView({ block: "center" });
			item.click();
			await sleep(1000);
		};
		acode.exec("open", "settings");
		await press(".list-item", "Theme");
		await press("#theme-list .list-item", data);
		const stack = acode.require("actionStack");
		for (let i = 0; i < 2; i++) { stack.pop(); await sleep(700); }
		return 1`,
		name,
	);
}

/** Shows or hides the terminal panel. */
async function panel(shown) {
	await js(
		`if (($('.kite-terminal-panel')?.hidden === false) !== data) acode.exec("toggle-terminal-panel");
		await sleep(900);
		return 1`,
		shown,
	);
}

async function front() {
	sh("am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity");
	await sleep(1500);
}

/** Ten o'clock, full battery, nothing else: Android's own demo mode. */
function quietStatusBar() {
	sh("settings put global sysui_demo_allowed 1");
	const tell = (more) =>
		sh(`am broadcast -a com.android.systemui.demo -e command ${more}`);
	tell("enter");
	tell("clock -e hhmm 1000");
	tell("battery -e level 100 -e plugged false");
	tell("network -e wifi show -e level 4 -e mobile hide");
	tell("notifications -e visible false");
}

function shot(name) {
	const file = `${String(++shots).padStart(2, "0")}-${name}.png`;
	device.screenshot(path.join(out, file));
	return file;
}
