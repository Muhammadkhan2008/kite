import {
	activeView,
	selectionOrDocument,
	transformLines,
	transformSelection,
} from "builtins/editorUtils";
import toast from "components/toast";

export const caseConverter = {
	id: "case-converter",
	name: "Case Converter",
	description:
		"UPPER, lower, Title, camelCase, PascalCase, snake_case, kebab-case and CONSTANT_CASE.",
	icon: "format_size",
	category: "Text",
	activate(ctx) {
		const cases = {
			upper: (text) => text.toUpperCase(),
			lower: (text) => text.toLowerCase(),
			title: (text) =>
				text.toLowerCase().replace(/\b\p{L}/gu, (char) => char.toUpperCase()),
			camel: (text) =>
				words(text)
					.map((word, index) => (index ? capitalize(word) : word.toLowerCase()))
					.join(""),
			pascal: (text) => words(text).map(capitalize).join(""),
			snake: (text) => words(text).join("_").toLowerCase(),
			kebab: (text) => words(text).join("-").toLowerCase(),
			constant: (text) => words(text).join("_").toUpperCase(),
		};
		ctx.addCommands(
			Object.entries(cases).map(([id, convert]) => ({
				name: `case-${id}`,
				description: `Case: ${id}`,
				requiresView: false,
				exec: () => transformSelection(convert),
			})),
		);
	},
};

export const sortLines = {
	id: "sort-lines",
	name: "Sort Lines",
	description:
		"Sort ascending/descending, reverse, shuffle and remove duplicate lines.",
	icon: "unfold_more",
	category: "Text",
	activate(ctx) {
		const collator = new Intl.Collator(undefined, { numeric: true });
		ctx.addCommands([
			lineCommand("sort-lines-asc", "Sort lines ascending", (lines) =>
				[...lines].sort(collator.compare),
			),
			lineCommand("sort-lines-desc", "Sort lines descending", (lines) =>
				[...lines].sort(collator.compare).reverse(),
			),
			lineCommand("reverse-lines", "Reverse lines", (lines) =>
				[...lines].reverse(),
			),
			lineCommand("shuffle-lines", "Shuffle lines", shuffle),
			lineCommand("unique-lines", "Remove duplicate lines", (lines) => [
				...new Set(lines),
			]),
		]);
	},
};

export const lineTools = {
	id: "line-tools",
	name: "Whitespace & Line Tools",
	description:
		"Trim trailing whitespace, remove empty lines, join lines, number lines, tabs ↔ spaces.",
	icon: "notes",
	category: "Text",
	activate(ctx) {
		ctx.addCommands([
			lineCommand(
				"trim-trailing-whitespace",
				"Trim trailing whitespace",
				(lines) => lines.map((line) => line.replace(/[ \t]+$/, "")),
			),
			lineCommand("remove-empty-lines", "Remove empty lines", (lines) =>
				lines.filter((line) => line.trim()),
			),
			lineCommand("number-lines", "Number lines", (lines) =>
				lines.map((line, index) => `${index + 1}. ${line}`),
			),
			{
				name: "join-lines",
				description: "Join lines",
				requiresView: false,
				exec: () =>
					transformSelection((text) => text.replace(/\s*\n\s*/g, " ")),
			},
			{
				name: "tabs-to-spaces",
				description: "Convert tabs to spaces",
				requiresView: false,
				exec: () => transformSelection((text) => text.replace(/\t/g, "  ")),
			},
			{
				name: "spaces-to-tabs",
				description: "Convert indentation spaces to tabs",
				requiresView: false,
				exec: () =>
					transformSelection((text) =>
						text.replace(/^( {2})+/gm, (indent) =>
							"\t".repeat(indent.length / 2),
						),
					),
			},
		]);
	},
};

export const wordCount = {
	id: "word-count",
	name: "Word & Character Count",
	description:
		"Counts words, characters, lines and reading time of the file or selection.",
	icon: "text_format",
	category: "Text",
	activate(ctx) {
		ctx.addCommand({
			name: "word-count",
			description: "Show word count",
			requiresView: false,
			exec() {
				const view = activeView();
				if (!view) return;
				const { text, isSelection } = selectionOrDocument(view);
				const wordTotal = (text.match(/\S+/g) || []).length;
				const minutes = Math.max(1, Math.round(wordTotal / 200));
				toast(
					`${isSelection ? "Selection" : "File"}: ${wordTotal} words · ${text.length} chars · ${text.split("\n").length} lines · ~${minutes} min read`,
					5000,
				);
			},
		});
	},
};

function lineCommand(name, description, transform) {
	return {
		name,
		description,
		requiresView: false,
		exec: () => transformLines(transform),
	};
}

function words(text) {
	return text
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean);
}

function capitalize(word) {
	return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function shuffle(lines) {
	const result = [...lines];
	for (let index = result.length - 1; index > 0; index--) {
		const swap = Math.floor(Math.random() * (index + 1));
		[result[index], result[swap]] = [result[swap], result[index]];
	}
	return result;
}
