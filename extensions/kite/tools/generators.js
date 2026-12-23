// Generators: insert a UUID, random password, timestamp or lorem ipsum at the cursor.
import { activeView, insertAtCursor } from "builtins/editorUtils";

(() => {
	const ID = "kite.tools.generators";
	const LOREM =
		"lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum".split(
			" ",
		);
	function password(length = 20) {
		const chars =
			"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+";
		return [...crypto.getRandomValues(new Uint32Array(length))]
			.map((n) => chars[n % chars.length])
			.join("");
	}
	function sentence(count) {
		const pick = Array.from(
			{ length: count },
			(_, i) =>
				LOREM[
					(i * 7 + Math.floor(Math.random() * LOREM.length)) % LOREM.length
				],
		);
		const text = pick.join(" ");
		return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
	}
	function paragraph() {
		return Array.from({ length: 5 }, () =>
			sentence(8 + Math.floor(Math.random() * 8)),
		).join(" ");
	}
	const ITEMS = [
		["uuid", "UUID v4", () => crypto.randomUUID()],
		["password", "Strong password (20 chars)", () => password(20)],
		[
			"hex",
			"Random hex (32 chars)",
			() =>
				[...crypto.getRandomValues(new Uint8Array(16))]
					.map((x) => x.toString(16).padStart(2, "0"))
					.join(""),
		],
		["iso", "Date & time (ISO)", () => new Date().toISOString()],
		["unix", "Unix timestamp", () => String(Math.floor(Date.now() / 1000))],
		["sentence", "Lorem ipsum: sentence", () => sentence(10)],
		["paragraph", "Lorem ipsum: paragraph", paragraph],
		[
			"paragraphs",
			"Lorem ipsum: 3 paragraphs",
			() => [paragraph(), paragraph(), paragraph()].join("\n\n"),
		],
	];
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-insert-generated",
			description: "Insert: UUID, password, timestamp, lorem…",
			requiresView: false,
			async exec() {
				const view = activeView();
				if (!view) return;
				const id = await acode.select(
					"Insert",
					ITEMS.map(([key, label]) => [key, label]),
				);
				const item = ITEMS.find(([key]) => key === id);
				if (item) insertAtCursor(view, item[2]());
			},
		});
	});
	acode.setPluginUnmount(ID, () =>
		acode.removeCommand("kite-insert-generated"),
	);
})();
