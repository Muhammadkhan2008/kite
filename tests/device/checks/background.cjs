// The agent works on while the user is somewhere else on the phone.
const {
	ask,
	atRest,
	closeAll,
	openFolder,
	says,
	useProvider,
} = require("../app.cjs");
const { ID, isWorking, notice, press, screenText } = require("../shade.cjs");
const OPEN_SHADE = "cmd statusbar expand-notifications";
const CLOSE_SHADE = "cmd statusbar collapse";
const HOME = "input keyevent 3";
const PIN = "2580";
const START = "am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity";
const CHAT = "!!$('#sidebar .ai-chat')?.getClientRects().length";

module.exports = [
	{
		id: "BG-1",
		title:
			"Behind other apps the agent works on, asks there and tells the result",
		seconds: 150,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite);
			provider.play([
				{
					tool: "write_file",
					args: { path: "bg.txt", content: "one\n" },
					wait: 4000,
				},
				{
					tool: "run_command",
					args: { command: "echo two >> bg.txt" },
					wait: 4000,
				},
				{ text: "The background work is finished.", wait: 8000 },
			]);
			await ask(js, "Work in the background");
			sh(HOME);
			// The page hears a moment later that it is not on screen any more.
			await kite.until(() => isWorking(kite), 10000);
			const working = notice(kite, ID.work);
			const question = await until(kite, ID.news, "The agent needs your OK");
			sh(OPEN_SHADE);
			await kite.sleep(1500);
			const shots = [kite.shot("agent-asks-outside")];
			await press(kite, "Allow");
			sh(CLOSE_SHADE);
			const result = await until(kite, ID.news, "The agent is done");
			const file = sh(`cat ${dir}/shop/bg.txt`);
			const after = { service: isWorking(kite), notice: notice(kite, ID.work) };
			sh(OPEN_SHADE);
			await kite.sleep(1500);
			shots.push(kite.shot("agent-result-outside"));
			await press(kite, result.title);
			await kite.until(() => js(CHAT), 15000);
			await kite.sleep(1000);
			shots.push(kite.shot("result-opens-chat"));
			const left = notice(kite, ID.news);
			const took = await js("return $$('.ai-took').at(-1)?.innerText || ''");
			const seen = {
				working,
				question,
				result,
				file,
				after,
				left,
				took,
				shots,
			};
			if (
				!/^Worked for .* · 3\.6k tokens read, 120 written$/.test(took) ||
				working?.title !== "Agent is working" ||
				!question.text.includes("echo two") ||
				question.buttons.join() !== "Deny,Allow" ||
				file !== "one\ntwo" ||
				after.service ||
				after.notice ||
				left
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
	{
		id: "BG-2",
		title:
			"Deny and Stop work from the notification; danger is only answered in Kite",
		seconds: 170,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite);
			provider.play([
				{
					tool: "run_command",
					args: { command: "touch denied.txt" },
					wait: 3000,
				},
				{ tool: "run_command", args: { command: "pkill -f node" }, wait: 1000 },
			]);
			await ask(js, "Ask me twice");
			sh(HOME);
			await until(kite, ID.news, "The agent needs your OK");
			sh(OPEN_SHADE);
			await press(kite, "Deny");
			const danger = await kite.until(() => {
				const it = notice(kite, ID.news);
				return it?.text.includes("pkill") && it;
			}, 30000);
			const heard = JSON.stringify(provider.requests.at(-1).body.messages);
			await kite.sleep(1500);
			const shots = [kite.shot("danger-outside")];
			await press(kite, "Stop");
			sh(CLOSE_SHADE);
			await kite.until(() => !isWorking(kite), 15000);
			await kite.sleep(1500);
			const left = [notice(kite, ID.work), notice(kite, ID.news)];
			const files = sh(`ls ${dir}/shop`);
			sh(START);
			await kite.sleep(1500);
			shots.push(kite.shot("stopped-outside"));
			const seen = { danger, left, shots };
			if (
				danger.buttons.join() !== "Deny" ||
				files.includes("denied.txt") ||
				!/denied|declined|refused/i.test(heard) ||
				left.some(Boolean)
			)
				throw new Error(
					JSON.stringify({ ...seen, files, heard: heard.slice(-500) }),
				);
			return seen;
		},
	},
	{
		id: "BG-3",
		title: "The agent goes on while the phone sleeps deeply (Doze)",
		seconds: 170,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite);
			const steps = [1, 2, 3, 4].map((n) => ({
				tool: "write_file",
				args: { path: `asleep-${n}.txt`, content: `${n}\n` },
				wait: 12000,
			}));
			provider.play([...steps, { text: "Done in the night.", wait: 3000 }]);
			const began = Date.now();
			await ask(js, "Work while I sleep");
			sh("dumpsys battery unplug");
			sh("input keyevent 223");
			await kite.sleep(3000);
			let doze;
			try {
				sh("dumpsys deviceidle force-idle");
				doze = sh("dumpsys deviceidle get deep");
				const result = await until(kite, ID.news, "The agent is done", 110000);
				const took = Math.round((Date.now() - began) / 1000);
				const files = sh(`cat ${dir}/shop/asleep-*.txt`).split("\n");
				if (doze !== "IDLE" || files.length !== 4)
					throw new Error(JSON.stringify({ doze, files }));
				return { doze, result, files, tookSeconds: took, answersTook: 51 };
			} finally {
				sh("dumpsys deviceidle unforce");
				sh("dumpsys battery reset");
				await wake(kite);
			}
		},
	},
	{
		id: "BG-4",
		title: "A locked phone allows nothing before it is unlocked",
		seconds: 170,
		async run(kite) {
			const { js, sh, dir, provider } = kite;
			await ready(kite);
			provider.play([
				{
					tool: "run_command",
					args: { command: "touch locked.txt" },
					wait: 6000,
				},
				{ text: "It was allowed.", wait: 500 },
			]);
			sh(`locksettings set-pin ${PIN}`);
			const made = () => sh(`ls ${dir}/shop`).includes("locked.txt");
			try {
				await ask(js, "Touch a file");
				sh("input keyevent 223");
				const asked = await until(kite, ID.news, "The agent needs your OK");
				await kite.sleep(1500);
				sh("input keyevent 224");
				await kite.sleep(2500);
				const seenLocked = screenText(kite);
				const shots = [kite.shot("locked-question")];
				const tapped = await press(kite, "Allow", 15000).then(
					() => true,
					() => false,
				);
				await kite.sleep(4000);
				shots.push(kite.shot("locked-after-allow"));
				const whileLocked = made();
				await unlock(kite);
				await kite.sleep(2500);
				// Android does what was tapped as soon as the PIN is right. If not,
				// the question waits in the chat: Kite is on the screen again.
				if (!tapped || !made()) await kite.tap(".ai-chat button", "Allow");
				const unlocked = await kite.until(made, 15000);
				const seen = { asked, seenLocked, tapped, whileLocked, unlocked };
				if (whileLocked || !asked.text.includes("locked.txt"))
					throw new Error(JSON.stringify(seen));
				return { ...seen, shots };
			} finally {
				await unlock(kite);
				sh(`locksettings clear --old ${PIN}`);
				sh(START);
				await kite.sleep(1500);
				await js("$('.ai-stop')?.click(); return 1");
			}
		},
	},
	{
		id: "BG-5",
		title:
			"Swiped away in the middle of a task: Android says so, and Continue is there",
		seconds: 170,
		async run(kite) {
			const { js, sh, provider, APP } = kite;
			await ready(kite);
			provider.play([
				{ tool: "write_file", args: { path: "half.txt", content: "half\n" } },
				{ text: "never read", wait: 60000 },
			]);
			await ask(js, "A long task");
			await kite.sleep(7000);
			const before = isWorking(kite);
			sh("input keyevent 187");
			await kite.sleep(2500);
			const recents = kite.shot("recent-apps");
			const [w, h] = sh("wm size | tail -n 1")
				.match(/(\d+)x(\d+)/)
				.slice(1);
			// Kite's card is in the middle, or at the right as the last one used.
			// A hint of Android's own can take the first swipe, and a busy
			// emulator can miss a fast one.
			const places = [w / 2, Math.round(w * 0.75)];
			for (const ms of [150, 300, 100, 500]) {
				for (const x of places) {
					if (!isWorking(kite)) break;
					sh(`input swipe ${x} ${Math.round(h * 0.5)} ${x} 0 ${ms}`);
					await kite.sleep(1500);
				}
			}
			const said = await until(kite, ID.news, "The agent was interrupted");
			await kite.sleep(1000);
			const after = { service: isWorking(kite), notice: notice(kite, ID.work) };
			sh(START);
			await kite.connect();
			await require("../app.cjs").started(js);
			await js("acode.exec('ai-chat'); return 1");
			const chat = await says(js, "Continue");
			const shot = kite.shot("interrupted");
			const seen = { before, said, after, shots: [recents, shot] };
			if (
				!before ||
				after.service ||
				after.notice ||
				!chat.includes("A long task")
			)
				throw new Error(
					JSON.stringify({ ...seen, chat, pid: sh(`pidof ${APP} || true`) }),
				);
			return seen;
		},
	},
	{
		id: "BAR-1",
		title: "With the chat closed a mark and a bar show that the agent asks",
		seconds: 120,
		async run(kite) {
			const { js, provider } = kite;
			await ready(kite);
			provider.play([
				{ tool: "run_command", args: { command: "echo bar" }, wait: 3000 },
				{ text: "The bar has done its work.", wait: 3000 },
			]);
			await ask(js, "Show the bar");
			await js("acode.exec('toggle-sidebar'); await sleep(800); return 1");
			const working = await js("document.body.dataset.agent");
			await js(
				"return await until(() => $('.agent-bar[data-state=asking]'), 20000) && 1",
			);
			await kite.sleep(500);
			const said = await js(
				"$('.agent-bar').innerText.replace(/\\n+/g, ' | ')",
			);
			const shots = [kite.shot("agent-bar")];
			await kite.tap(".agent-bar-open");
			await kite.sleep(1200);
			const keyboard = kite.keyboardShown();
			shots.push(kite.shot("agent-bar-opened"));
			await kite.tap(".tool-card.approval .allow");
			await js("acode.exec('toggle-sidebar'); return 1");
			await js(
				"return await until(() => $('.agent-bar[data-state=done]'), 20000) && 1",
			);
			const result = await js(
				"$('.agent-bar').innerText.replace(/\\n+/g, ' | ')",
			);
			shots.push(kite.shot("agent-bar-done"));
			await js("return await until(() => !$('.agent-bar'), 12000) && 1");
			const mark = await js("document.body.dataset.agent");
			await js("acode.exec('ai-chat'); await sleep(800); return 1");
			const markAfter = await js("document.body.dataset.agent || ''");
			const seen = { working, said, keyboard, result, mark, markAfter, shots };
			if (
				working !== "working" ||
				!said.includes("echo bar") ||
				keyboard ||
				!result.includes("The bar has done its work.") ||
				mark !== "done" ||
				markAfter
			)
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
];

async function ready(kite) {
	const { js, sh } = kite;
	sh(CLOSE_SHADE);
	sh(START);
	await closeAll(js);
	await atRest(js);
	await openFolder(kite, "shop");
	await useProvider(js);
}

function until(kite, id, title, ms = 40000) {
	return kite.until(() => {
		const it = notice(kite, id);
		return it?.title === title && it;
	}, ms);
}

/** Android 11 goes on asking for a PIN that is taken away while it is locked. */
async function unlock(kite) {
	const { sh, sleep } = kite;
	const isLocked = () =>
		/mKeyguardShowing=true/.test(sh("dumpsys activity activities"));
	await wake(kite);
	if (!isLocked()) return;
	sh(`input text ${PIN}`);
	sh("input keyevent 66");
	await kite.until(() => !isLocked(), 10000);
	await sleep(800);
}

/** Turns the screen on and pushes the lock screen away. */
async function wake({ sh, sleep }) {
	sh("input keyevent 224");
	await sleep(800);
	sh("wm dismiss-keyguard");
	await sleep(1500);
}
