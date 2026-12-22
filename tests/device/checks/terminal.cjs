// The real terminal: Alpine, its server's key, and the kite command.
const { type, content } = require("../shell.cjs");
const SERVER = "http://127.0.0.1:28767/execute-command";

module.exports = [
	{
		id: "TERM-1",
		title: "Sets up Linux and opens a shell in the project",
		seconds: 480,
		async run(kite) {
			const { js, dir } = kite;
			await js("acode.exec('toggle-terminal-panel'); return 1");
			await kite.sleep(8000);
			const setup = kite.shot("terminal-setup");
			await kite.until(
				() => js("!!$('.kite-terminal-panel .xterm')").catch(() => false),
				420000,
			);
			await kite.sleep(4000);
			const file = `${dir}/shell.txt`;
			await type(
				kite,
				`(pwd; uname -m; grep PRETTY /etc/os-release; tty; echo end) > ${file}`,
			);
			const said = await content(kite, file);
			if (!said[0].endsWith("/Kite-check/shop"))
				throw new Error(`the shell is not in the project: ${said}`);
			const drawnBy = await js(
				"$('.kite-terminal-panel .xterm-rows') ? 'DOM' : 'WebGL'",
			);
			return { said, drawnBy, shots: [setup, kite.shot("terminal-ready")] };
		},
	},
	{
		id: "SEC-2",
		title: "Another app cannot use the terminal server",
		async run({ adb, sh, asApp }) {
			// Comes in as the shell user, so as another app for Kite.
			adb(["forward", "tcp:28767", "tcp:8767"]);
			const post = async (query) => {
				const response = await fetch(`${SERVER}${query}`, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: '{"command":"id"}',
				});
				return response.status;
			};
			const key = asApp("cat files/axs-key");
			const answer = {
				withoutKey: await post(""),
				wrongKey: await post(`?key=${"0".repeat(48)}`),
				withKitesKey: await post(`?key=${key}`),
				otherAppReadsTheKeyFile: sh(
					"cat /data/data/com.kite.editor/files/axs-key 2>&1 || true",
				).replace(key, "THE KEY"),
			};
			if (
				answer.withoutKey !== 401 ||
				answer.wrongKey !== 401 ||
				answer.withKitesKey !== 200 ||
				answer.otherAppReadsTheKeyFile.includes("THE KEY")
			)
				throw new Error(JSON.stringify(answer));
			return answer;
		},
	},
	{
		id: "KITE-1",
		title: "`kite` in the terminal opens a folder and a file at a line",
		seconds: 120,
		async run(kite) {
			const { js, sh, dir } = kite;
			const made = `${dir}/made-by-agent`;
			sh(`mkdir -p ${made}/src; seq 1 9 > ${made}/src/main.py`);
			await type(
				kite,
				`kite ${made}; kite ${made}/src/main.py:3; (kite status; echo end) > ${dir}/status.txt 2>&1`,
			);
			const status = await content(kite, `${dir}/status.txt`);
			const state = await js(`
				const line = () => {
					const { state } = editorManager.editor;
					return state.doc.lineAt(state.selection.main.head).number;
				};
				await until(() => editorManager.activeFile.uri?.endsWith("main.py") && line() === 3, 30000);
				return { file: editorManager.activeFile.uri, line: line(), folders: addedFolder.map((it) => it.title) };`);
			if (!state.folders.includes("made-by-agent"))
				throw new Error(JSON.stringify(state));
			await kite.sleep(1500);
			return { ...state, status, shot: kite.shot("kite-command") };
		},
	},
	{
		id: "KITE-2",
		title: "`kite run` runs a command in a terminal the user sees",
		async run(kite) {
			const file = `${kite.dir}/ran.txt`;
			await type(kite, `kite run "(tty; echo end) > ${file}"`);
			const said = await content(kite, file);
			return { said, shot: kite.shot("kite-run") };
		},
	},
];
