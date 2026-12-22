import type { ChangeDesc, Text } from "@codemirror/state";

interface Point {
	from: number;
	to: number;
}

interface Widgets {
	points: Point[];
	rebuildPoints(doc: Text, changes: ChangeDesc | null, changed: number[]): void;
}

/**
 * canvas-view (0.0.16 to 0.0.19) keeps drawing a widget that is gone when text
 * was put in exactly where it stood: it looks for the widget between a start
 * after the new text and an end before it. Such widgets are taken out here,
 * and their new place is read again.
 */
export default function dropMovedWidgets(view: unknown): void {
	const { decos } = view as { decos?: Widgets };
	const rebuild = decos?.rebuildPoints;
	if (!decos || !rebuild) return;
	decos.rebuildPoints = (doc, changes, changed) => {
		if (changes) {
			decos.points = decos.points.filter(({ from, to }) => {
				const start = changes.mapPos(from, 1);
				if (start <= changes.mapPos(to, -1)) return true;
				changed.push(start, start);
				return false;
			});
		}
		rebuild.call(decos, doc, changes, changed);
	};
}
