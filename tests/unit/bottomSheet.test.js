// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { back, built } = vi.hoisted(() => ({ back: new Map(), built: [] }));
vi.mock("lib/actionStack", () => ({
	default: {
		push: ({ id, action }) => back.set(id, action),
		remove: (id) => back.delete(id),
	},
}));
vi.mock("components/referencesPanel/referencesTab", () => ({
	openReferencesTab() {},
}));
vi.mock("components/referencesPanel/utils", () => ({
	clearHighlightCache() {},
	getReferencesStats: (all) => ({ text: `${all.length} found` }),
	buildFlatList: (references) =>
		new Promise((resolve) => built.push(() => resolve(references))),
	createReferenceItem: ({ name }) => {
		const $item = document.createElement("p");
		$item.textContent = name;
		return $item;
	},
	navigateToReference() {},
}));

globalThis.tag = tag;
const { default: bottomSheet } = await import("components/bottomSheet");
const { showReferencesPanel } = await import("components/referencesPanel");

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	document.body.innerHTML = "";
	back.clear();
});

describe("a sheet from below", () => {
	it("stands in its place again after it was dragged away", () => {
		const { sheet, $panel, $handle } = makeSheet();
		sheet.show();
		vi.advanceTimersByTime(50);
		drag($handle, 160);
		expect(sheet.visible).toBe(false);
		vi.advanceTimersByTime(400);
		expect($panel.isConnected).toBe(false);
		sheet.show();
		expect($panel.isConnected).toBe(true);
		expect($panel.style.transform).toBe("");
	});

	it("stays when it is opened again while it still leaves", () => {
		const { sheet, $panel } = makeSheet();
		sheet.show();
		sheet.hide();
		vi.advanceTimersByTime(100);
		sheet.show();
		vi.advanceTimersByTime(1000);
		expect($panel.isConnected).toBe(true);
		expect($panel.classList.contains("visible")).toBe(true);
		back.get("test")();
		expect(sheet.visible).toBe(false);
	});

	it("gets taller when it is pulled up", () => {
		const { sheet, $panel, $handle } = makeSheet();
		sheet.show();
		drag($handle, -80);
		expect($panel.classList.contains("expanded")).toBe(true);
		expect($panel.style.maxHeight).toBe("");
	});
});

describe("references", () => {
	it("a slow answer does not land under the next search", async () => {
		const first = showReferencesPanel({ symbolName: "first" });
		first.setReferences([{ name: "of the first" }]);
		const second = showReferencesPanel({ symbolName: "Map<string>" });
		first.setReferences([{ name: "late" }]);
		second.setReferences([{ name: "of the second" }]);
		for (const finish of built.reverse()) finish();
		await vi.advanceTimersByTimeAsync(10);
		const $panel = document.querySelector(".references-panel");
		expect($panel.querySelector(".symbol-name").textContent).toBe(
			"Map<string>",
		);
		expect($panel.querySelector(".references-list").textContent).toBe(
			"of the second",
		);
	});
});

function makeSheet() {
	const [$mask, $panel, $handle] = ["span", "div", "div"].map((name) =>
		document.createElement(name),
	);
	const onHide = vi.fn();
	return {
		sheet: bottomSheet("test", { $mask, $panel, $handle, onHide }),
		$panel,
		$handle,
	};
}

function drag($handle, distance) {
	$handle.onmousedown({ clientY: 100 });
	for (const [type, clientY] of [
		["mousemove", 100 + distance],
		["mouseup", 100 + distance],
	]) {
		document.dispatchEvent(new MouseEvent(type, { clientY }));
	}
}
