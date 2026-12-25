// Android's own bars around Kite.
const { closeAll } = require("../app.cjs");
const { bottomBar } = require("../shade.cjs");
const START = "am start -W -n com.kite.editor/com.foxdebug.acode.MainActivity";

module.exports = [
	{
		id: "BARS-1",
		title: "Android's own buttons can be seen below Kite, also after a dialog",
		seconds: 120,
		async run(kite) {
			const { js, sh } = kite;
			const seen = {};
			const look = async (name) => {
				await kite.sleep(1500);
				seen[name] = bottomBar(kite);
				if (!isSeen(seen[name])) seen[name].window = barState(kite);
			};
			await closeAll(js);
			await look("page");
			await js("acode.alert('One', 'two'); return 1");
			await look("dialog");
			await closeAll(js);
			await look("afterDialog");
			await js(
				"acode.newEditorFile('bars.txt', { text: 'text' }); await sleep(1000); return 1",
			);
			await kite.tap(".editor-container .cm-line");
			await kite.until(kite.keyboardShown, 10000);
			await look("keyboard");
			sh("input keyevent 4");
			await look("afterKeyboard");
			sh("input keyevent 3");
			await kite.sleep(1500);
			sh(START);
			await look("cameBack");
			seen.shot = kite.shot("bottom-bar");
			if (Object.values(seen).some((it) => it.window))
				throw new Error(JSON.stringify(seen));
			return seen;
		},
	},
];

/** A quarter darker or lighter than what is behind it. White on white is 1.05. */
function isSeen({ darkest, lightest, most }) {
	return darkest / most < 0.75 || lightest / most > 1.25;
}

/** What Android knows about the bars: which window decides, and its wishes. */
function barState({ sh, APP }) {
	const policy = sh(
		"dumpsys window displays | grep -E 'mLastSystemUiFlags|mLastAppearance|mLastBehavior|mTopFullscreenOpaque|mNavigationBarController|mLastFocusedWindow=|mFocusedWindow=|mInputMethodWindow|NAV_BAR|mTransientState|mState=' | sort -u | head -20",
	);
	const windows = sh("dumpsys window windows")
		.split(/\n {2}Window #/)
		.filter((it) => /InputMethod|MainActivity/.test(it.split("\n")[0]))
		.map((it) =>
			it
				.split("\n")
				.filter((line) =>
					/^\d+ Window|sysui=|apr=|vsysui|mPolicyVis|isVisible|isOnScreen|mHasSurface|pfl=|fl=/.test(
						line,
					),
				)
				.map((line) => line.trim())
				.join(" / "),
		);
	return { app: APP, policy: policy.replace(/\s+/g, " "), windows };
}
