// Apps made on the phone itself: kite-apk in Kite's terminal, then installed
// and used like any other app.
const path = require("node:path");
const { type, content } = require("../shell.cjs");
const KHARCHA = path.join(__dirname, "../../../examples/kharcha/app");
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
		id: "APK-3",
		title:
			"The app that Kite's agent wrote is built on the phone and keeps its data",
		seconds: 200,
		async run(kite) {
			const { sh, adb, dir } = kite;
			const at = `${dir}/apps/Kharcha`;
			const log = `${dir}/kharcha.txt`;
			sh(`mkdir -p ${dir}/apps`);
			adb(["push", KHARCHA, at]);
			await type(kite, `(kite-apk build ${at}; echo end) > ${log} 2>&1`);
			const said = await content(kite, log);
			const apk = `${at}/build/Kharcha-1.0.1.apk`;
			const answer = sh(`cat ${apk} | pm install -r -S $(stat -c %s ${apk})`);
			if (!answer.includes("Success")) throw new Error(`${said}: ${answer}`);
			sh("am start -W -n app.kharcha.offline/.MainActivity");
			await tapOn(kite, '[^"]{0,3}Add expense');
			await kite.sleep(1500);
			sh("input text 250.50");
			sh("input keyevent ENTER");
			await find(kite, "₹250.50");
			const shots = [kite.shot("kharcha-saved")];
			sh("am force-stop app.kharcha.offline");
			sh("am start -W -n app.kharcha.offline/.MainActivity");
			await find(kite, "₹250.50");
			shots.push(kite.shot("kharcha-restarted"));
			const about = sh("dumpsys package app.kharcha.offline");
			if (about.includes("android.permission.INTERNET")) {
				throw new Error("It asks for the internet");
			}
			sh("am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity");
			return { said, shots };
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
