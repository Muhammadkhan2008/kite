// @vitest-environment happy-dom
import tag from "html-tag-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({
	QUICKTOOLS_ROWS: 1,
	QUICKTOOLS_GROUPS: 1,
	QUICKTOOLS_GROUP_CAPACITY: 4,
	value: {},
	update: vi.fn(),
}));
vi.mock("lib/settings", () => ({ default: settings }));
vi.mock("lib/actionStack", () => ({
	default: { push: vi.fn(), remove: vi.fn() },
}));
vi.mock("utils/haptic", () => ({ default: vi.fn() }));
vi.mock("utils/helpers", () => ({ default: { showAd: vi.fn() } }));
vi.mock("components/page", () => ({
	default: () =>
		Object.defineProperty(document.createElement("div"), "body", {
			set(content) {
				this.append(content);
			},
		}),
}));
vi.mock("components/quickTools/items", () => ({
	description: () => "",
	default: Array.from({ length: 6 }, (_, id) => ({
		id: `item-${id}`,
		action: "insert",
		letters: String(id),
	})),
}));

globalThis.tag = tag;
const { default: openPage } = await import("pages/quickTools/quickTools");

beforeEach(() => {
	vi.useFakeTimers();
	globalThis.strings = {};
	globalThis.app = document.body;
	document.body.innerHTML = "";
	window.toast = vi.fn();
	settings.value.quicktoolsItems = [0, 1, 2, 3];
});
afterEach(() => vi.useRealTimers());

const slot = (index) =>
	document.querySelectorAll(".active-grid .tool-item")[index];

function touch(type, target) {
	const event = new Event(type, { bubbles: true, cancelable: true });
	event.touches = [{ clientX: 0, clientY: 0 }];
	target.dispatchEvent(event);
}

function drag(from, to) {
	touch("touchstart", slot(from));
	vi.advanceTimersByTime(400);
	document.elementFromPoint = () => slot(to);
	touch("touchmove", slot(from));
	touch("touchend", slot(from));
}

it("drags a button every time, also after a drag or a tap", () => {
	openPage();
	drag(0, 1);
	expect(settings.value.quicktoolsItems).toEqual([1, 0, 2, 3]);
	drag(0, 2);
	expect(settings.value.quicktoolsItems).toEqual([2, 0, 1, 3]);
	touch("touchstart", slot(3));
	touch("touchend", slot(3));
	drag(0, 3);
	expect(settings.value.quicktoolsItems).toEqual([3, 0, 1, 2]);
});
