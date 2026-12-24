import "./diffView.scss";
import { diffLines } from "agent/changes";

const MOST = 400;

/**
 * The changed lines of a file with a few lines around them.
 * @param {string|null} before
 * @param {string|null} after
 * @returns {HTMLElement[]}
 */
export default function diffView(before, after) {
	const { hunks, tooLarge } = diffLines(before, after);
	const $lines = [];
	let shown = 0;
	if (tooLarge) {
		$lines.push(note("Too many changes to compare: showing the new file."));
	}
	for (const hunk of hunks) {
		if (shown >= MOST) break;
		$lines.push(<div className="ai-diff-hunk">{hunk.header}</div>);
		for (const { type, text } of hunk.lines) {
			if (shown++ >= MOST) break;
			const kind = type === "+" ? "add" : type === "-" ? "del" : "ctx";
			$lines.push(
				<div className={`ai-diff-line ${kind}`}>{`${type} ${text}`}</div>,
			);
		}
	}
	if (shown >= MOST) {
		$lines.push(
			note(`Diff cut at ${MOST} lines. Open the file to see all of it.`),
		);
	}
	if (!hunks.length) $lines.push(note("No line changes."));
	return $lines;
}

function note(text) {
	return <div className="ai-diff-note">{text}</div>;
}
