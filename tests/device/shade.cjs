// Android's own screen around Kite: notifications, settings and the keyboard.
const ID = { work: 20, news: 21 };

module.exports = {
	ID,
	notice,
	press,
	screenText,
	isWorking,
	typeText,
	film,
	bottomBar,
};

/** One of Kite's notifications: its texts and buttons, or null. */
function notice({ sh, APP }, id) {
	const all = sh("dumpsys notification --noredact", { timeout: 30000 });
	const posted = all.split("NotificationRecord(").slice(1);
	const mine = posted.find(
		(it) => it.includes(`pkg=${APP} `) && it.includes(` id=${id} `),
	);
	if (!mine) return null;
	const field = (name) =>
		mine.match(new RegExp(`${name}=\\w+ \\(([^\\n]*)\\)`))?.[1] || "";
	const buttons = [...mine.matchAll(/\[\d+\] "([^"]*)" -> PendingIntent/g)];
	return {
		title: field("android.title"),
		text: field("android.text"),
		buttons: [...new Set(buttons.map((it) => it[1]))],
	};
}

/**
 * Taps the text on Android's screen, inside or outside of Kite. The buttons of
 * a folded notification are only there after it was unfolded; the others stay
 * folded, or they would push it off the screen.
 */
async function press(kite, text, ms = 25000) {
	const wanted = text.toLowerCase();
	const tap = (at) => kite.sh(`input tap ${at.join(" ")}`);
	let seen = [];
	const at = await kite
		.until(async () => {
			seen = nodes(kite);
			const found = seen.find((it) => it.text.toLowerCase() === wanted);
			if (found) return found.at;
			const arrow = agentArrow(seen);
			if (arrow) tap(arrow.at);
			await kite.sleep(900);
			return null;
		}, ms)
		.catch(() => {
			const texts = seen.map((it) => it.text).filter(Boolean);
			throw new Error(`no "${text}" on the screen: ${texts.join(" | ")}`);
		});
	tap(at);
	await kite.sleep(1000);
}

/** The arrow that unfolds a notification of the agent, or their group. */
function agentArrow(all) {
	const titles = all.filter(({ text }) => /^(the )?agent /i.test(text));
	const far = ({ at }) =>
		Math.min(...titles.map((title) => Math.abs(title.at[1] - at[1])));
	return all
		.filter((it) => it.label === "Expand" && far(it) < 260)
		.sort((a, b) => far(a) - far(b))[0];
}

function screenText(kite) {
	return nodes(kite)
		.map((it) => it.text)
		.filter(Boolean)
		.join(" | ");
}

function nodes({ sh }) {
	const file = "/sdcard/kite-screen.xml";
	sh(`uiautomator dump ${file} >/dev/null 2>&1 || true`, { timeout: 30000 });
	const xml = sh(`cat ${file} 2>/dev/null; rm -f ${file}`);
	return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
		const [left, top, right, bottom] = node
			.match(/bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/)
			.slice(1)
			.map(Number);
		return {
			text: node.match(/ text="([^"]*)"/)[1],
			label: node.match(/ content-desc="([^"]*)"/)[1],
			at: [(left + right) >> 1, (top + bottom) >> 1],
		};
	});
}

/** Android knows that the agent is busy, so it leaves Kite alone. */
function isWorking({ sh, APP }) {
	const services = sh(`dumpsys activity services ${APP}`);
	const agent = services
		.split("ServiceRecord{")
		.find((it) => it.includes("AgentService"));
	return /isForeground=true/.test(agent || "");
}

/** Types on the phone's keyboard; the words may hold spaces and signs. */
function typeText({ sh }, text) {
	const typed = text.replaceAll(" ", "%s").replaceAll("'", "'\\''");
	sh(`input text '${typed}'`);
}

/** Films the screen while `run` works, for what a picture cannot show. */
async function film({ sh, adb, sleep, out }, name, seconds, run) {
	const file = `/sdcard/${name}.mp4`;
	sh(
		`nohup screenrecord --size 540x1170 --bit-rate 3000000 --time-limit ${seconds} ${file} >/dev/null 2>&1 &`,
	);
	await sleep(1200);
	const value = await run();
	await sleep(seconds * 1000);
	adb(["pull", file, `${out}/${name}.mp4`]);
	sh(`rm -f ${file}`);
	return { value, film: `${name}.mp4` };
}

/** How dark the darkest and the lightest dot of Android's bottom bar are. */
function bottomBar({ adb }) {
	const raw = adb(["exec-out", "screencap"], { encoding: "buffer" });
	const [width, height] = [raw.readUInt32LE(0), raw.readUInt32LE(4)];
	const start = raw.length - width * height * 4;
	const light = [];
	// The strip in the middle of the buttons, or the line of the gestures.
	for (let y = height - 100; y < height - 10; y += 2) {
		for (let x = 0; x < width; x += 3) {
			const at = start + (y * width + x) * 4;
			light.push((raw[at] * 3 + raw[at + 1] * 6 + raw[at + 2]) / 10);
		}
	}
	light.sort((a, b) => a - b);
	return {
		darkest: light[0],
		lightest: light.at(-1),
		most: light[light.length >> 1],
	};
}
