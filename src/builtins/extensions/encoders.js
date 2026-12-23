import {
	activeView,
	copyText,
	selectionOrDocument,
	transformSelection,
} from "builtins/editorUtils";
import toast from "components/toast";
import select from "dialogs/select";
import { fromBase64, toBase64 } from "utils/base64Text";
import jsonText from "utils/jsonText";

const ENTITY = /&(?:#x[\da-f]+|#\d+|[a-z][\da-z]*);?/gi;

export const base64Tools = {
	id: "base64",
	name: "Base64 Encoder",
	description: "Encode and decode Base64 (UTF-8 safe).",
	icon: "code",
	category: "Encoding",
	activate(ctx) {
		ctx.addCommands([
			textCommand("base64-encode", "Base64: Encode", toBase64),
			textCommand("base64-decode", "Base64: Decode", fromBase64),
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
				// One entity at a time: tags of the text must stay text.
				const $entity = document.createElement("i");
				return text.replace(ENTITY, (entity) => {
					$entity.innerHTML = entity;
					return $entity.textContent;
				});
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
				jsonText(text, { indent: "  " }),
			),
			textCommand("json-minify", "JSON: Minify", (text) => jsonText(text)),
			textCommand("json-sort-keys", "JSON: Sort keys", (text) =>
				jsonText(text, { indent: "  ", sort: true }),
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
