// Apps made on the phone itself: kite-apk in Kite's terminal, then installed
// and used like any other app.
const { type, content } = require("../shell.cjs");
const APPS = [
	["web", "My-Habits", "com.example.myhabits"],
	["java", "Counter", "com.example.counter"],
];

module.exports = [
	{
		id: "APK-1",
		title: "The terminal builds Android apps, and they install and work",
		seconds: 1100,
		async run(kite) {
			const { sh, dir } = kite;
			sh(`rm -rf ${dir}/apps; mkdir -p ${dir}/apps`);
			const log = `${dir}/apps/log.txt`;
			const started = Date.now();
			await type(
				kite,
				`(cd ${dir}/apps; kite-apk setup --yes; ${APPS.map(
					([kind, name]) =>
						`kite-apk new ${kind} ${name}; kite-apk build ${name}`,
				).join("; ")}; du -sh /opt/kite-apk; echo end) > ${log} 2>&1`,
			);
			const said = await content(kite, log, 900000).catch((error) => {
				throw new Error(`${error.message}: ${sh(`tail -c 600 ${log}`)}`);
			});
			const minutes = ((Date.now() - started) / 60000).toFixed(1);
			const builds = said.filter((line) => line.startsWith("Ready  "));
			if (builds.length !== APPS.length) throw new Error(said.join("\n"));
			const shots = [];
			for (const [, name, id] of APPS) {
				const apk = `${dir}/apps/${name}/build/${name}-1.0.0.apk`;
				const answer = sh(`cat ${apk} | pm install -r -S $(stat -c %s ${apk})`);
				if (!answer.includes("Success")) throw new Error(`${name}: ${answer}`);
				sh(`am start -W -n ${id}/.MainActivity`);
				await tapOn(kite, "Tapped 0 times");
				await find(kite, "Tapped 1 times");
				shots.push(kite.shot(`made-app-${name}`));
			}
			return { minutes, builds, shots };
		},
	},
	{
		id: "APK-2",
		title: "kite install opens Android's own installer",
		seconds: 90,
		async run(kite) {
			const { sh, dir } = kite;
			sh("am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity");
			await kite.sleep(1500);
			const log = `${dir}/install.txt`;
			await type(
				kite,
				`(kite install ${dir}/apps/Counter/build/Counter-1.0.0.apk; echo end) > ${log} 2>&1`,
			);
			const said = await content(kite, log);
			await kite.sleep(2500);
			const front = sh(
				"dumpsys activity activities | grep -m1 -E 'ResumedActivity'",
			);
			const shot = kite.shot("installer");
			sh("input keyevent BACK");
			sh("am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity");
			if (!/packageinstaller|settings/i.test(front)) {
				throw new Error(`${front}\n${said.join("\n")}`);
			}
			return { said, front: front.trim(), shot };
		},
	},
];

/** The middle of the text on the screen, whichever app shows it. */
async function find({ sh, until }, text) {
	let place;
	await until(() => {
		sh(
			"uiautomator dump /sdcard/Kite-check/screen.xml >/dev/null 2>&1 || true",
		);
		const screen = sh("cat /sdcard/Kite-check/screen.xml || true");
		const node = new RegExp(
			`(?:text|content-desc)="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`,
			"i",
		).exec(screen);
		if (!node) return false;
		const [left, top, right, bottom] = node.slice(1).map(Number);
		place = [(left + right) >> 1, (top + bottom) >> 1];
		return true;
	}, 40000);
	return place;
}

async function tapOn(kite, text) {
	const [x, y] = await find(kite, text);
	kite.sh(`input tap ${x} ${y}`);
}
