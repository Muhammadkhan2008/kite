// Install, first start, and who may call native code.
const fs = require("node:fs");
const { checkSaved, started } = require("../app.cjs");

module.exports = [
	{
		id: "START-1",
		title: "Installs clean and starts",
		seconds: 180,
		async run(kite) {
			const { adb, sh, js, APP, facts } = kite;
			try {
				adb(["uninstall", APP]);
			} catch {}
			adb(["install", "-g", kite.apk], { timeout: 170000 });
			sh(`appops set ${APP} MANAGE_EXTERNAL_STORAGE allow || true`);
			sh("rm -rf /sdcard/Kite-check; mkdir -p /sdcard/Kite-check");
			adb(["logcat", "-c"]);
			const began = Date.now();
			sh(`am start -W -n ${APP}/com.foxdebug.acode.MainActivity`);
			await firstPage(kite);
			facts.startMs = Date.now() - began;
			facts.android = sh("getprop ro.build.version.release");
			facts.api = sh("getprop ro.build.version.sdk");
			facts.device = sh("getprop ro.product.model");
			facts.webview = await js(
				"navigator.userAgent.match(/Chrome\\/([\\d.]+)/)[1]",
			);
			facts.app = sh(`dumpsys package ${APP} | grep -m2 version`).replace(
				/\s+/g,
				" ",
			);
			facts.apkBytes = fs.statSync(kite.apk).size;
			await kite.sleep(3000);
			await checkSaved(js);
			return { ...facts, shot: kite.shot("first-start") };
		},
	},
	{
		id: "SEC-1",
		title: "A web page in a frame cannot call native code",
		async run({ js }) {
			const answer = await js(`
				const frame = document.createElement("iframe");
				frame.setAttribute("sandbox", "allow-scripts");
				const reply = new Promise((r) => addEventListener("message", (e) => { if (e.data?.bridge) r(e.data); }));
				frame.srcdoc = '<script>const said = {bridge: typeof Android};' +
					'try { said.without = Android.exec("", "System", "getFilesDir", "[]", 1); } catch (e) { said.without = "" + e; }' +
					'try { said.old = Android.exec("System", "getFilesDir", "[]", 1); } catch (e) { said.old = "" + e; }' +
					'parent.postMessage(said, "*")<' + '/script>';
				document.body.append(frame);
				const said = await Promise.race([reply, sleep(8000)]);
				frame.remove();
				return { said, app: await new Promise((r) => system.getFilesDir(r, r)), inPage: !!$('meta[name="kite-bridge"]') };`);
			if (!answer.said || answer.said.without !== false)
				throw new Error(`the frame got an answer: ${JSON.stringify(answer)}`);
			if (!String(answer.app).includes("com.kite.editor") || answer.inPage)
				throw new Error(`the app itself: ${JSON.stringify(answer)}`);
			return answer;
		},
	},
];

/** A phone that just started may make a new window or two at first. */
async function firstPage(kite) {
	for (let tries = 1; ; tries++) {
		try {
			await kite.connect();
			await started(kite.js);
			return;
		} catch (error) {
			if (tries === 4 || kite.isConnected()) throw error;
			await kite.sleep(1500);
		}
	}
}
