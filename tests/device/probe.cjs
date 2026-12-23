// Who in Kite holds the fonts provider of Google Play services, and for how long.
const fs = require("node:fs");
const path = require("node:path");
const { APP, adb, sh, sleep } = require("./device.cjs");
const out = "evidence";
const START = `am start -n ${APP}/com.foxdebug.acode.MainActivity >/dev/null`;
const results = [];

(async () => {
	fs.mkdirSync(out, { recursive: true });
	for (const apk of process.argv.slice(2)) {
		const name = path.basename(apk, ".apk");
		sh(`pm uninstall ${APP} || true`);
		adb(["install", "-r", "-g", apk], { timeout: 180000 });
		sh(START);
		await sleep(25000);
		sh(`am force-stop ${APP}`);
		// When it is held, in seconds since the start.
		const lines = sh(
			`${START}; b=$(cut -d. -f1 /proc/uptime); for i in $(seq 70); do echo "T $(cut -d' ' -f1 /proc/uptime) $b"; dumpsys activity providers | grep -E "ContentProviderRecord|-> .*${APP}" | grep -B1 -- "-> " | grep -A1 "google.android.gms" | grep -- "->"; done`,
			{ timeout: 170000 },
		).split("\n");
		let at = "";
		const held = [];
		for (const line of lines) {
			const time = line.match(/^T (\S+) (\S+)/);
			if (time) at = (time[1] - time[2]).toFixed(1);
			else held.push(`${at}s ${line.trim().replace(/^.*u0a\d+ /, "")}`);
		}
		// Which code asks for it.
		sh(`am force-stop ${APP}`);
		const stacks = sh(
			`${START}; for i in $(seq 45); do su 0 debuggerd -j $(pidof ${APP}) 2>/dev/null; echo; done`,
			{ timeout: 170000 },
		);
		const blocks = stacks.split(/\n\s*\n/).filter((it) => /[Ff]ont/.test(it));
		const seen = [...new Set(blocks.map((it) => it.replace(/0x[0-9a-f]+|\d+/g, "#")))];
		fs.writeFileSync(`${out}/${name}-stacks.txt`, `${stacks.length} bytes, ${blocks.length} blocks with a font\n\n${seen.join("\n\n")}`);
		fs.writeFileSync(`${out}/${name}-all.txt`, stacks.slice(0, 400000));
		// Does it survive?
		const alive = {};
		for (const wait of [6, 8, 12, 12, 16, 20, 35]) {
			sh(`am force-stop ${APP}`);
			sh(START);
			await sleep(wait * 1000);
			const pid = sh(`pidof ${APP} || true`);
			sh("am force-stop com.google.android.gms");
			await sleep(3000);
			(alive[wait] ||= []).push(!!pid && sh(`pidof ${APP} || true`) === pid);
			await sleep(6000);
		}
		const table = sh(`su 0 ls -la /data/data/${APP}/cache/WebView /data/data/${APP}/files 2>&1 || true`);
		results.push({ name, held: [...new Set(held)].slice(0, 60), alive, table });
		console.log(JSON.stringify(results.at(-1), null, 1));
	}
	fs.writeFileSync(`${out}/results.json`, JSON.stringify({ facts: { android: sh("getprop ro.build.version.release") }, results }, null, 1));
	fs.writeFileSync(`${out}/logcat.txt`, adb(["logcat", "-d", "-v", "time"]).split("\n").filter((it) => /[Ff]onts|depends on provider/.test(it)).join("\n"));
	process.exit(0);
})();
