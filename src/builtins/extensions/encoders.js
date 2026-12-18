import {
	activeView,
	copyText,
	selectionOrDocument,
	transformSelection,
} from "builtins/editorUtils";
import toast from "components/toast";
import select from "dialogs/select";

export const base64Tools = {
	id: "base64",
	name: "Base64 Encoder",
	description: "Encode and decode Base64 (UTF-8 safe).",
	icon: "code",
	category: "Encoding",
	activate(ctx) {
		ctx.addCommands([
			textCommand("base64-encode", "Base64: Encode", (text) =>
				btoa(String.fromCharCode(...new TextEncoder().encode(text))),
			),
			textCommand("base64-decode", "Base64: Decode", (text) =>
				new TextDecoder().decode(
					Uint8Array.from(atob(text.trim()), (char) => char.charCodeAt(0)),
				),
			),
		]);
	},
};

export const urlTools = {
	id: "url-encode",
	name: "URL Encoder",
	description: "Percent-encode and decode URLs and query strings.",
	icon: "link",
	category: "Encoding",
	activate(ctx) {
		ctx.addCommands([
			textCommand("url-encode", "URL: Encode", encodeURIComponent),
			textCommand("url-decode", "URL: Decode", decodeURIComponent),
		]);
	},
};

export const htmlEntities = {
	id: "html-entities",
	name: "HTML Entities",
	description: "Escape and unescape HTML special characters.",
	icon: "html5",
	category: "Encoding",
	activate(ctx) {
		const entities = {
			"&": "&amp;",
			"<": "&lt;",
			">": "&gt;",
			'"': "&quot;",
			"'": "&#39;",
		};
		ctx.addCommands([
			textCommand("html-escape", "HTML: Escape", (text) =>
				text.replace(/[&<>"']/g, (char) => entities[char]),
			),
			textCommand("html-unescape", "HTML: Unescape", (text) => {
				const $area = document.createElement("textarea");
				$area.innerHTML = text;
				return $area.value;
			}),
		]);
	},
};

export const jsonTools = {
	id: "json-tools",
	name: "JSON Tools",
	description: "Pretty-print, minify, validate and sort keys of JSON.",
	icon: "javascript",
	category: "Encoding",
	activate(ctx) {
		ctx.addCommands([
			textCommand("json-format", "JSON: Format", (text) =>
				JSON.stringify(JSON.parse(text), null, 2),
			),
			textCommand("json-minify", "JSON: Minify", (text) =>
				JSON.stringify(JSON.parse(text)),
			),
			textCommand("json-sort-keys", "JSON: Sort keys", (text) =>
				JSON.stringify(sortKeys(JSON.parse(text)), null, 2),
			),
			{
				name: "json-validate",
				description: "JSON: Validate",
				requiresView: false,
				exec() {
					const view = activeView();
					if (!view) return;
					try {
						JSON.parse(selectionOrDocument(view).text);
						toast("✓ Valid JSON");
					} catch (error) {
						toast(`✗ ${error.message}`, 5000);
					}
				},
			},
		]);
	},
};

export const hashGenerator = {
	id: "hash-generator",
	name: "Hash Generator",
	description: "SHA-1, SHA-256, SHA-384 and SHA-512 of the selection or file.",
	icon: "vpn_key",
	category: "Encoding",
	activate(ctx) {
		ctx.addCommand({
			name: "hash-generate",
			description: "Generate hash of selection",
			requiresView: false,
			async exec() {
				const view = activeView();
				if (!view) return;
				const algorithm = await select("Hash algorithm", [
					"SHA-1",
					"SHA-256",
					"SHA-384",
					"SHA-512",
				]);
				if (!algorithm) return;
				const data = new TextEncoder().encode(selectionOrDocument(view).text);
				const digest = await crypto.subtle.digest(algorithm, data);
				const hex = [...new Uint8Array(digest)]
					.map((byte) => byte.toString(16).padStart(2, "0"))
					.join("");
				copyText(hex);
			},
		});
	},
};

function textCommand(name, description, transform) {
	return {
		name,
		description,
		requiresView: false,
		exec: () => transformSelection(transform),
	};
}

function sortKeys(value) {
	if (Array.isArray(value)) return value.map(sortKeys);
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.keys(value)
				.sort()
				.map((key) => [key, sortKeys(value[key])]),
		);
	}
	return value;
}
