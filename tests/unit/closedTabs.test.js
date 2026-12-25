import { beforeEach, expect, it, vi } from "vitest";

vi.mock("cm/editorUtils", () => ({
	getScrollPosition: ({ scrollDOM }) => scrollDOM,
	getSelection: ({ selection }) => selection,
}));

let closedTabs;
const open = new Set();
const editor = {
	selection: { ranges: [{ from: 4, to: 9 }], mainIndex: 0 },
	scrollDOM: { scrollTop: 640, scrollLeft: 8 },
};

beforeEach(async () => {
	vi.resetModules();
	open.clear();
	globalThis.editorManager = {
		editor,
		activeFile: null,
		getFile: (uri) => (open.has(uri) ? { uri } : undefined),
	};
	({ default: closedTabs } = await import("lib/closedTabs"));
});

it("gives the tabs back, the last one first, each where it was read", () => {
	const left = {
		session: { selection: { ranges: [{ from: 2, to: 2 }], mainIndex: 0 } },
		lastScrollTop: 120,
	};
	close("a.js", { ...left, encoding: "utf-16le" });
	const active = { id: "b", loaded: true };
	editorManager.activeFile = active;
	close("b.js", active);

	expect(closedTabs.any).toBe(true);
	expect(closedTabs.take()).toMatchObject({
		uri: "b.js",
		cursorPos: { ranges: [{ from: 9, to: 9 }], mainIndex: 0 },
		scrollTop: 640,
	});
	expect(closedTabs.take()).toMatchObject({
		uri: "a.js",
		encoding: "utf-16le",
		cursorPos: { ranges: [{ from: 2, to: 2 }], mainIndex: 0 },
		scrollTop: 120,
	});
	expect(closedTabs.take()).toBeUndefined();
	expect(closedTabs.any).toBe(false);
});

it("leaves out what is open again, has no file or was only lent", () => {
	close("a.js");
	close("open.js");
	close("");
	close("content://other.app/1", { persistInSession: false });
	open.add("open.js");
	expect(closedTabs.take().uri).toBe("a.js");
	expect(closedTabs.any).toBe(false);
});

it("names a file once and keeps the last twenty", () => {
	close("a.js");
	close("b.js");
	close("a.js");
	expect(closedTabs.take().uri).toBe("a.js");
	expect(closedTabs.take().uri).toBe("b.js");
	expect(closedTabs.take()).toBeUndefined();

	for (let at = 0; at < 25; at++) close(`${at}.js`);
	const names = [];
	for (let tab = closedTabs.take(); tab; tab = closedTabs.take())
		names.push(tab.uri);
	expect(names).toHaveLength(20);
	expect(names[0]).toBe("24.js");
	expect(names.at(-1)).toBe("5.js");
});

function close(uri, file = {}) {
	closedTabs.add({ id: uri, uri, ...file });
}
