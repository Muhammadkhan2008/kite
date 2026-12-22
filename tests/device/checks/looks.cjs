// What Review 6 asks to see on a real screen (C07, C09, P2-01, P2-05).
const { closeAll } = require("../app.cjs");
const { type, content } = require("../shell.cjs");
const SHOW =
	"if ($('.kite-terminal-panel')?.hidden !== false) acode.exec('toggle-terminal-panel'); await sleep(1500); return 1";
const PASTE = `const target = $(".kite-panel-session:not([hidden]) .xterm-helper-textarea");
	const clip = new DataTransfer();
	clip.setData("text/plain", data);
	target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clip, bubbles: true, cancelable: true }));
	await sleep(1200);`;
/** Text that is cut off or runs into the text next to it. */
const CLIPPED = `$$(".paste-guard li").filter((it) => it.scrollWidth > it.clientWidth + 1 || it.scrollHeight > it.clientHeight + 1).map((it) => it.innerText.slice(0, 40))`;

module.exports = [
	{
		id: "C07",
		title: "Running processes tell the shells apart by name and PID",
		async run(kite) {
			const { js, dir } = kite;
			await js(SHOW);
			await type(kite, `(echo $$; echo end) > ${dir}/pid.txt`);
			await content(kite, `${dir}/pid.txt`);
			await js(
				"acode.exec('running-processes'); await until(() => $('.process-item'), 15000); await sleep(1500); return 1",
			);
			const rows = await js(
				"$$('.process-item-header').map((it) => it.innerText.replace(/\\n+/g, ' | '))",
			);
			const shot = kite.shot("processes");
			await closeAll(js);
			const shells = rows.filter((it) => /terminal|shell/i.test(it));
			if (!shells.length || new Set(shells).size !== shells.length)
				throw new Error(JSON.stringify(rows));
			return { rows, shot };
		},
	},
	{
		id: "C09",
		title: "The paste question fits and nothing runs before the choice",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir } = kite;
			await js(SHOW);
			const answer = {};
			for (const count of [2, 28]) {
				const lines = Array.from(
					{ length: count },
					(_, i) => `echo pasted-${i + 1} >> ${dir}/pasted.txt`,
				);
				await js(`${PASTE} return 1`, lines.join("\n"));
				const title = await js(
					"$('.paste-guard .title, .paste-guard')?.innerText.split('\\n')[0]",
				);
				answer[count] = {
					title,
					clipped: await js(CLIPPED),
					choices: await js(
						"$$('.paste-guard li').map((it) => it.innerText.replace(/\\n+/g, ' | ').slice(0, 90))",
					),
					shot: kite.shot(`paste-${count}`),
				};
				await closeAll(js);
				if (!title?.includes(`${count} lines`) || answer[count].clipped.length)
					throw new Error(JSON.stringify(answer));
			}
			answer.ran = sh(`cat ${dir}/pasted.txt 2>/dev/null || echo nothing`);
			if (answer.ran !== "nothing") throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "P2-01",
		title: "A long line reaches the shell unchanged, also after rotating",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir } = kite;
			await js(SHOW);
			const line = Array.from({ length: 60 }, (_, i) => `w${i}-é✓`).join(" ");
			const send = (file) =>
				type(kite, `printf '%s\\nend\\n' '${line}' > ${dir}/${file}`);
			await send("long1.txt");
			const first = await content(kite, `${dir}/long1.txt`);
			const shots = [kite.shot("long-line")];
			sh("settings put system accelerometer_rotation 0");
			sh("settings put system user_rotation 1");
			await kite.sleep(4000);
			await kite.connect();
			await js(SHOW);
			await send("long2.txt");
			const second = await content(kite, `${dir}/long2.txt`);
			shots.push(kite.shot("long-line-landscape"));
			sh("settings put system user_rotation 0");
			await kite.sleep(4000);
			await kite.connect();
			await js(SHOW);
			shots.push(kite.shot("long-line-back"));
			if (first[0] !== line || second[0] !== line)
				throw new Error(JSON.stringify({ first, second }));
			return { bytes: Buffer.byteLength(line), same: true, shots };
		},
	},
	{
		id: "P2-05",
		title: "A full-screen program gets the real size with the keyboard open",
		async run(kite) {
			const { js, dir, sh } = kite;
			await js(SHOW);
			const measure = async (name) => {
				await type(kite, `(stty size; echo end) > ${dir}/size-${name}.txt`);
				const [size] = await content(kite, `${dir}/size-${name}.txt`);
				const [rows, columns] = size.split(" ").map(Number);
				const fits = await js(
					`const at = ".kite-panel-session:not([hidden])";
					const screen = $(at + " .xterm-screen").getBoundingClientRect();
					const box = $(at).getBoundingClientRect();
					return screen.right <= box.right + 1 && screen.bottom <= box.bottom + 1 && box.bottom <= innerHeight + 1;`,
				);
				return { rows, columns, fits };
			};
			const closed = await measure("closed");
			await kite.tap(".kite-panel-session:not([hidden]) .xterm-screen");
			await kite.sleep(2000);
			const open = await measure("open");
			const shot = kite.shot("size-with-keyboard");
			if (kite.keyboardShown()) sh("input keyevent 4");
			await kite.sleep(1500);
			const answer = { closed, open, shot };
			if (!closed.fits || !open.fits || open.columns < 30 || open.rows < 3)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
];
