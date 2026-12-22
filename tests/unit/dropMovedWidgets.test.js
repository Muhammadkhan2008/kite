import { EditorState } from "@codemirror/state";
import dropMovedWidgets from "cm/dropMovedWidgets";
import { describe, expect, it } from "vitest";

/** The part of canvas-view 0.0.16 that forgets to take a widget out. */
const canvas = (points, now) => ({
	decos: {
		points,
		rebuildPoints(doc, changes, changed) {
			const within = (from, to) =>
				changed.some(
					(start, i) => i % 2 === 0 && start <= to && changed[i + 1] >= from,
				);
			const kept = this.points.filter(
				({ from, to }) =>
					!within(changes.mapPos(from, 1), changes.mapPos(to, -1)),
			);
			const fresh = now.filter(({ from, to }) => within(from, to));
			this.points = [
				...kept.map((it) => ({ ...it, from: changes.mapPos(it.from, 1) })),
				...fresh,
			];
		},
	},
});
const typed = (doc, from, insert) => {
	const { changes, state } = EditorState.create({ doc }).update({
		changes: { from, insert },
	});
	return [state.doc, changes];
};

describe("widgets of the canvas editor", () => {
	it("are gone when text took their place", () => {
		const view = canvas([{ from: 4, to: 4, name: "ghost" }], []);
		dropMovedWidgets(view);
		view.decos.rebuildPoints(...typed("let ", 4, "sum"), [4, 4]);
		expect(view.decos.points).toEqual([]);
	});

	it("stay once when they moved behind the new text", () => {
		const chip = { from: 7, to: 7, name: "chip" };
		const view = canvas([{ from: 4, to: 4, name: "chip" }], [chip]);
		dropMovedWidgets(view);
		view.decos.rebuildPoints(...typed("let ", 4, "sum"), [4, 4]);
		expect(view.decos.points).toEqual([chip]);
	});

	it("elsewhere are not touched", () => {
		const view = canvas([{ from: 1, to: 1, name: "far" }], []);
		dropMovedWidgets(view);
		view.decos.rebuildPoints(...typed("let ", 4, "sum"), []);
		expect(view.decos.points).toEqual([{ from: 1, to: 1, name: "far" }]);
	});

	it("does nothing to a view without them", () => {
		expect(() => dropMovedWidgets({})).not.toThrow();
	});
});
