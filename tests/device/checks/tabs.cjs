// Terminal tabs and the keyboard (Review 6: C04-C12, C15).
const { type, content } = require("../shell.cjs");
const TAB = ".kite-panel-tab";
const NAMES = `$$("${TAB}").map((it) => it.textContent)`;
const HIDE = '.kite-panel-bar [title="Hide"]';
const SCREEN = ".kite-panel-session:not([hidden]) .xterm-screen";
const SHOW = "acode.exec('toggle-terminal-panel'); await sleep(1500); return 1";

module.exports = [
	{
		id: "C04",
		title: "Restart keeps the panel and gives a new shell",
		async run(kite) {
			const { js, dir } = kite;
			await type(kite, `MARK=old; (echo $$; echo end) > ${dir}/pid1.txt`);
			const [before] = await content(kite, `${dir}/pid1.txt`);
			await kite.tap('.kite-panel-bar [title="Restart"]');
			await kite.sleep(5000);
			await type(kite, `(echo $$; echo "[$MARK]"; echo end) > ${dir}/pid2.txt`);
			const [after, mark] = await content(kite, `${dir}/pid2.txt`);
			const shown = await js("!$('.kite-terminal-panel').hidden");
			const answer = { before, after, mark, shown };
			if (before === after || mark !== "[]" || !shown)
				throw new Error(JSON.stringify(answer));
			return { ...answer, shot: kite.shot("tab-restarted") };
		},
	},
	{
		id: "C05",
		title: "Stops at eight tabs, also with fast taps",
		seconds: 150,
		async run(kite) {
			const { js } = kite;
			const add = `$('.kite-panel-bar [title="New terminal tab"]').click()`;
			while ((await js(NAMES)).length < 7) {
				const count = (await js(NAMES)).length;
				await js(`${add}; return 1`);
				await js(
					`return await until(() => ${NAMES}.length > data, 20000)`,
					count,
				);
				await kite.sleep(800);
			}
			await js(`${add}; ${add}; return 1`);
			await kite.sleep(7000);
			const tabs = await js(NAMES);
			if (tabs.length !== 8) throw new Error(`${tabs.length} tabs: ${tabs}`);
			return { tabs, shot: kite.shot("eight-tabs") };
		},
	},
	{
		id: "C06",
		title: "The selected tab scrolls fully into view",
		async run(kite) {
			const answer = {};
			for (const [name, index] of Object.entries({ first: 0, last: 7 })) {
				await kite.js(
					`$$("${TAB}")[data].click(); await sleep(700); return 1`,
					index,
				);
				answer[name] = await kite.js(`
					const box = $(".kite-panel-tabs").getBoundingClientRect();
					const tab = $("${TAB}.active").getBoundingClientRect();
					return tab.left >= box.left - 1 && tab.right <= box.right + 1;`);
				answer[`${name}Shot`] = kite.shot(`tab-${name}`);
			}
			if (!answer.first || !answer.last)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "C11",
		title: "Hide leaves a closed keyboard closed, and closes the terminal's",
		async run(kite) {
			await kite.js("document.activeElement?.blur(); return 1");
			await kite.sleep(1000);
			const closed = { before: kite.keyboardShown() };
			await kite.tap(HIDE);
			await kite.sleep(1200);
			closed.after = kite.keyboardShown();
			await kite.js(SHOW);
			await kite.tap(SCREEN);
			await kite.sleep(1500);
			const open = { before: kite.keyboardShown() };
			open.shot = kite.shot("keyboard-open");
			await kite.tap(HIDE);
			await kite.sleep(1500);
			open.after = kite.keyboardShown();
			const answer = { closed, open, shot: kite.shot("panel-hidden") };
			if (closed.before || closed.after || !open.before || open.after)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "C15",
		title: "What is typed stays visible when the keyboard opens and closes",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir } = kite;
			await js(SHOW);
			const bottoms = [];
			const shots = [];
			for (const round of [1, 2]) {
				await kite.tap(SCREEN);
				await kite.sleep(1500);
				sh(
					`input text 'echo%sround${round}%s>>%s/sdcard/Kite-check/typed.txt'`,
				);
				await kite.sleep(800);
				bottoms.push(
					await js(
						"[Math.round($('.kite-terminal-panel').getBoundingClientRect().bottom), innerHeight]",
					),
				);
				shots.push(kite.shot(`typing-${round}`));
				sh("input keyevent 66");
				if (kite.keyboardShown()) sh("input keyevent 4");
				await kite.sleep(1500);
				shots.push(kite.shot(`keyboard-closed-${round}`));
			}
			await type(kite, `echo end >> ${dir}/typed.txt`);
			const received = await content(kite, `${dir}/typed.txt`);
			if (received.join() !== "round1,round2")
				throw new Error(`received ${received}`);
			return { received, panelBottomAndPageHeight: bottoms, shots };
		},
	},
];
