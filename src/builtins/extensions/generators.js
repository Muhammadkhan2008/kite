import {
	activeView,
	insertAtCursor,
	transformSelection,
} from "builtins/editorUtils";
import color from "dialogs/color";
import prompt from "dialogs/prompt";
import select from "dialogs/select";

const LOREM =
	"Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.";

export const uuidGenerator = {
	id: "uuid",
	name: "UUID Generator",
	description: "Insert random v4 UUIDs at the cursor.",
	icon: "tag",
	category: "Generators",
	activate(ctx) {
		ctx.addCommand(
			insertCommand("insert-uuid", "Insert UUID", () => crypto.randomUUID()),
		);
	},
};

export const loremIpsum = {
	id: "lorem-ipsum",
	name: "Lorem Ipsum",
	description: "Insert placeholder paragraphs.",
	icon: "notes",
	category: "Generators",
	activate(ctx) {
		ctx.addCommand({
			name: "insert-lorem",
			description: "Insert lorem ipsum",
			requiresView: false,
			async exec() {
				const view = activeView();
				if (!view) return;
				const count = Number.parseInt(
					await prompt("Paragraphs", "1", "number"),
					10,
				);
				if (!count) return;
				insertAtCursor(
					view,
					Array(Math.min(count, 50)).fill(LOREM).join("\n\n"),
				);
			},
		});
	},
};

export const passwordGenerator = {
	id: "password-generator",
	name: "Password & Secret Generator",
	description:
		"Insert cryptographically random passwords, hex tokens and API secrets.",
	icon: "httpslock",
	category: "Generators",
	activate(ctx) {
		ctx.addCommands([
			insertCommand("insert-password", "Insert strong password", () =>
				randomString(
					20,
					"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_",
				),
			),
			insertCommand("insert-hex-token", "Insert 32-byte hex token", () =>
				[...crypto.getRandomValues(new Uint8Array(32))]
					.map((byte) => byte.toString(16).padStart(2, "0"))
					.join(""),
			),
		]);
	},
};

export const timestampTools = {
	id: "timestamp",
	name: "Date & Timestamp",
	description:
		"Insert ISO date, local date/time, Unix time and convert Unix ↔ ISO.",
	icon: "update",
	category: "Generators",
	activate(ctx) {
		ctx.addCommands([
			insertCommand("insert-iso-date", "Insert ISO date-time", () =>
				new Date().toISOString(),
			),
			insertCommand("insert-local-date", "Insert local date-time", () =>
				new Date().toLocaleString(),
			),
			insertCommand("insert-unix-time", "Insert Unix timestamp", () =>
				String(Math.floor(Date.now() / 1000)),
			),
			{
				name: "convert-timestamp",
				description: "Convert Unix ↔ ISO date",
				requiresView: false,
				exec: () =>
					transformSelection((text) => {
						const value = text.trim();
						if (/^\d{9,13}$/.test(value)) {
							const ms =
								value.length > 10 ? Number(value) : Number(value) * 1000;
							return new Date(ms).toISOString();
						}
						const date = new Date(value);
						if (Number.isNaN(date.getTime()))
							throw new Error("Not a date or timestamp");
						return String(Math.floor(date.getTime() / 1000));
					}),
			},
		]);
	},
};

export const colorTools = {
	id: "color-tools",
	name: "Color Tools",
	description: "Pick and insert colors, convert HEX ↔ RGB ↔ HSL.",
	icon: "colorize",
	category: "Generators",
	activate(ctx) {
		ctx.addCommands([
			{
				name: "pick-color",
				description: "Pick color and insert",
				requiresView: false,
				async exec() {
					const view = activeView();
					if (!view) return;
					const value = await color("#3399ff").catch(() => null);
					if (value) insertAtCursor(view, value);
				},
			},
			{
				name: "convert-color",
				description: "Convert color format",
				requiresView: false,
				async exec() {
					const format = await select("Convert to", ["hex", "rgb", "hsl"]);
					if (format)
						transformSelection((text) => convertColor(text.trim(), format));
				},
			},
		]);
	},
};

function insertCommand(name, description, produce) {
	return {
		name,
		description,
		requiresView: false,
		exec() {
			const view = activeView();
			if (view) insertAtCursor(view, produce());
		},
	};
}

function randomString(length, alphabet) {
	const values = crypto.getRandomValues(new Uint32Array(length));
	return [...values].map((value) => alphabet[value % alphabet.length]).join("");
}

function convertColor(text, format) {
	const $probe = document.createElement("div");
	$probe.style.color = text;
	if (!$probe.style.color) throw new Error("Select a valid CSS color");
	document.body.append($probe);
	const { color } = getComputedStyle($probe);
	$probe.remove();
	// oklch() and color() stay as they are, with numbers of another meaning.
	if (!color.startsWith("rgb"))
		throw new Error("This kind of color cannot be converted");
	const rgb = color.match(/[\d.]+/g).map(Number);
	const [r, g, b, a = 1] = rgb;
	if (format === "rgb")
		return a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`;
	if (format === "hex") {
		const alpha = a < 1 ? Math.round(a * 255) : null;
		return `#${[r, g, b, alpha]
			.filter((value) => value !== null)
			.map((value) => value.toString(16).padStart(2, "0"))
			.join("")}`;
	}
	const [h, s, l] = rgbToHsl(r, g, b);
	return a < 1 ? `hsla(${h}, ${s}%, ${l}%, ${a})` : `hsl(${h}, ${s}%, ${l}%)`;
}

function rgbToHsl(r, g, b) {
	const [rn, gn, bn] = [r / 255, g / 255, b / 255];
	const max = Math.max(rn, gn, bn);
	const min = Math.min(rn, gn, bn);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, Math.round(l * 100)];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	let h;
	if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
	else if (max === gn) h = (bn - rn) / d + 2;
	else h = (rn - gn) / d + 4;
	return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}
