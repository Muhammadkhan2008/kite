import { quote } from "lib/alpine";
import { onScreen, startScreen } from "vm/screen";

const KEY = /^[A-Za-z0-9_+]+$/;
const BUTTONS = { left: 1, middle: 2, right: 3 };
const WHEEL = { up: 4, down: 5, left: 6, right: 7 };
/** One "Always" from the user is for all of them. */
const GRANT = "vm-screen";
const AT = {
	x: number("Pixels from the left of the picture"),
	y: number("Pixels from the top of the picture"),
};

/**
 * Lets the agent see and use the screen of the user's VM. Every action
 * answers with a new picture, so the model sees what it did.
 * @type {import("./tools").AgentTool[]}
 */
export default [
	tool({
		name: "vm_start_screen",
		description:
			"Start the VM's screen (a desktop with a browser), so you can look at it and use it. The first time it installs what is missing, which takes some minutes. Needed once before the other vm_ screen tools.",
		title: () => "Start the VM's screen",
		async run(args, { workspace: { vm }, signal, onOutput }) {
			const facts = await startScreen(vm, { signal, onOutput });
			const { text, images } = await onScreen(vm, "", { signal });
			return { text: `${facts}\n${text}`, images };
		},
	}),
	tool({
		name: "vm_screen",
		description:
			"Take a picture of the VM's screen as it is now. Use it to look again after something needed time.",
		risk: "read",
		properties: { wait: number("Seconds to wait first, 0-30. Default 0") },
		title: () => "Look at the VM's screen",
		action: () => "",
		pause: ({ wait = 0 }) => wait,
	}),
	tool({
		name: "vm_open",
		description:
			"Open a web address in the browser on the VM's screen, or start a program with a window there.",
		properties: {
			url: text("Web address, for example http://localhost:3000"),
			program: text("Or a program with a window, for example xterm"),
			wait: number("Seconds to wait for it, 0-30. Default 8"),
		},
		title: ({ url, program }) => `Open ${url || program} on the VM`,
		action: open,
		pause: ({ wait = 8 }) => wait,
	}),
	tool({
		name: "vm_click",
		description: "Click on the VM's screen, at a place in the last picture.",
		properties: {
			...AT,
			button: { type: "string", enum: Object.keys(BUTTONS) },
			double: { type: "boolean", description: "Double click" },
		},
		required: ["x", "y"],
		title: ({ x, y }) => `Click at ${x}, ${y}`,
		action: ({ x, y, button = "left", double }) =>
			`${move(x, y)} click --repeat ${double ? 2 : 1} --delay 120 ${BUTTONS[button] || 1}`,
	}),
	tool({
		name: "vm_type",
		description:
			"Type text into what is active on the VM's screen. Click into the field first.",
		properties: {
			text: text("What to type"),
			enter: { type: "boolean", description: "Press Enter after it" },
		},
		required: ["text"],
		title: ({ text: words }) => `Type "${String(words).slice(0, 60)}"`,
		action: ({ text: words, enter }) =>
			[
				`xdotool type --delay 25 -- ${quote(words)}`,
				enter && "xdotool key --clearmodifiers Return",
			]
				.filter(Boolean)
				.join("\n"),
	}),
	tool({
		name: "vm_key",
		description:
			"Press keys on the VM's screen: Return, Tab, Escape, BackSpace, Page_Down, ctrl+l, ctrl+a, alt+Left …",
		properties: {
			keys: text("One key or combination, or several with spaces"),
		},
		required: ["keys"],
		title: ({ keys }) => `Press ${keys}`,
		action: press,
	}),
	tool({
		name: "vm_scroll",
		description: "Turn the mouse wheel on the VM's screen.",
		properties: {
			...AT,
			direction: { type: "string", enum: Object.keys(WHEEL) },
			steps: number("How far, 1-30. Default 5"),
		},
		required: ["direction"],
		title: ({ direction }) => `Scroll ${direction}`,
		action: ({ x = 640, y = 400, direction, steps = 5 }) =>
			`${move(x, y)} click --repeat ${whole(steps, 1, 30)} --delay 30 ${WHEEL[direction] || 5}`,
	}),
	tool({
		name: "vm_drag",
		description:
			"Press the mouse on the VM's screen, move it and let go: for sliders, drawing and selecting text.",
		properties: {
			...AT,
			to_x: number("Where it ends, from the left"),
			to_y: number("Where it ends, from the top"),
		},
		required: ["x", "y", "to_x", "to_y"],
		title: ({ x, y, to_x, to_y }) => `Drag ${x}, ${y} to ${to_x}, ${to_y}`,
		action: ({ x, y, to_x, to_y }) =>
			`${move(x, y)} mousedown 1\nsleep 0.2\n${move(to_x, to_y)}\nsleep 0.2\nxdotool mouseup 1`,
	}),
];

function tool({ properties = {}, required = [], action, pause, ...rest }) {
	return {
		risk: "command",
		grant: GRANT,
		icon: "cloud",
		isFor: ({ vm }) => !!vm,
		parameters: { type: "object", properties, required },
		run: (args, { workspace: { vm }, signal }) =>
			onScreen(vm, action(args), { pause: pause?.(args), signal }),
		...rest,
	};
}

/** The browser opens a page in the window it already has. */
function open({ url, program }) {
	if (!url && !program) throw new Error("Give a url or a program");
	const command = url
		? `$(for b in firefox-esr firefox chromium google-chrome; do command -v $b && break; done | head -1) ${quote(address(url))}`
		: `sh -c ${quote(program)}`;
	return `setsid nohup ${command} >/dev/null 2>&1 </dev/null &`;
}

function address(url) {
	const { protocol, href } = new URL(
		/^[a-z]+:/i.test(url) && !/^[\w.-]+:\d/.test(url) ? url : `http://${url}`,
	);
	if (!/^(https?|file|about):$/.test(protocol)) {
		throw new Error(`The browser is not opened for ${protocol} addresses`);
	}
	return href;
}

function press({ keys }) {
	const list = String(keys).trim().split(/\s+/);
	const wrong = list.find((key) => !KEY.test(key));
	if (wrong !== undefined)
		throw new Error(`"${wrong}" is not the name of a key`);
	return `xdotool key --clearmodifiers --delay 60 ${list.join(" ")}`;
}

function move(x, y) {
	return `xdotool mousemove --sync ${whole(x, 0, 1279)} ${whole(y, 0, 799)}`;
}

function whole(value, least, most) {
	const number = Math.round(Number(value));
	if (!Number.isFinite(number)) throw new Error(`${value} is not a number`);
	return Math.min(most, Math.max(least, number));
}

function number(description) {
	return { type: "number", description };
}

function text(description) {
	return { type: "string", description };
}
