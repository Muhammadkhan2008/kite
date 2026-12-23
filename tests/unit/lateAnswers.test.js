// @vitest-environment happy-dom
import { createRequire } from "node:module";
import tag from "html-tag-js";
import { expect, it, vi } from "vitest";

const { files, answers } = vi.hoisted(() => ({ files: [], answers: [] }));
vi.mock("lib/actionStack", () => ({ default: { push() {}, remove() {} } }));
vi.mock("lib/editorFile", () => ({
	default: class {
		constructor(filename, { content }) {
			Object.assign(this, { filename, content });
			files.push(this);
		}
		setCustomTitle() {}
		on() {}
		async remove(force, { ignorePinned } = {}) {
			if (this.pinned && !ignorePinned) return false;
			files.splice(files.indexOf(this), 1);
			return force;
		}
	},
}));
vi.mock("components/referencesPanel/utils", () => ({
	buildFlatList: async (references) => references,
	clearHighlightCache() {},
	getReferencesStats: (all) => ({ text: `${all.length} found` }),
	createReferenceItem: ({ name }) => {
		const $item = document.createElement("p");
		$item.textContent = name;
		return $item;
	},
	navigateToReference() {},
}));
vi.mock("cm/lsp", () => ({
	fetchDocumentSymbols: () =>
		new Promise((resolve) => {
			const selectionRange = { startLine: 1, startCharacter: 0 };
			answers.push((name) => resolve([{ name, kind: 12, selectionRange }]));
		}),
	navigateToSymbol() {},
}));

createRequire(import.meta.url)("html-tag-js/polyfill");
globalThis.tag = tag;
globalThis.app = document.body;
globalThis.editorManager = {
	getFile: (name) => files.find(({ filename }) => filename === name),
};
const { showSymbolsPanel } = await import("components/symbolsPanel");
const { openReferencesTab } = await import(
	"components/referencesPanel/referencesTab"
);

it("searching the same name again shows the new result", async () => {
	await openReferencesTab({ symbolName: "a", references: [{ name: "old" }] });
	files[0].pinned = true;
	await openReferencesTab({ symbolName: "a", references: [{ name: "new" }] });
	expect(files).toHaveLength(1);
	expect(files[0].content.textContent).toContain("new");
	expect(files[0].content.textContent).not.toContain("old");
});

it("the outline of a file is not replaced by a slower one", async () => {
	showSymbolsPanel({ view: {} });
	showSymbolsPanel({ view: {} });
	answers[1]("second");
	await Promise.resolve();
	answers[0]("first");
	await new Promise((resolve) => setTimeout(resolve, 5));
	const text = document.querySelector(".symbols-panel").textContent;
	expect(text).toContain("second");
	expect(text).not.toContain("first");
});
