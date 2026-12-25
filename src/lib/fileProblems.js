import { getLspDiagnostics } from "cm/lsp/diagnostics";

/**
 * What language servers and linters say about an open file.
 * @param {import("lib/editorFile").default} file
 * @returns {Array<{row: number, column: number, text: string, type: "error"|"warning"|"info"}>}
 */
export default function fileProblems(file) {
	const { session } = file;
	const isActiveFile = editorManager.activeFile?.id === file.id;
	const state =
		isActiveFile && editorManager.editor ? editorManager.editor.state : session;
	const annotations = [];
	if (typeof session?.getAnnotations === "function") {
		for (const item of session.getAnnotations() || []) {
			if (!item) continue;
			annotations.push({
				row: normalizeIndex(item.row),
				column: normalizeIndex(item.column),
				text: item.text || "",
				type: normalizeSeverity(item.type),
			});
		}
	}
	if (typeof state?.field === "function") {
		annotations.push(...readLspAnnotations(state));
	}
	return annotations;
}

/**
 * How many errors and warnings there are. Hints, "is never read" for one,
 * are on the Problems page but nothing to warn about.
 * @param {import("lib/editorFile").default} file
 * @param {import("@codemirror/state").EditorState} state
 */
export function countProblems({ session }, state) {
	const severities = [];
	if (typeof session?.getAnnotations === "function") {
		for (const item of session.getAnnotations() || []) {
			severities.push(item?.type);
		}
	}
	if (typeof state.field === "function") {
		for (const { severity } of getLspDiagnostics(state)) {
			severities.push(severity);
		}
	}
	return severities.filter((it) => normalizeSeverity(it) !== "info").length;
}

function readLspAnnotations(state) {
	const { doc } = state;
	if (typeof doc?.lineAt !== "function") return [];
	return getLspDiagnostics(state)
		.map((diagnostic) => {
			const start = clampPosition(diagnostic.from, doc.length);
			const line = doc.lineAt(start);
			const { message = "", source } = diagnostic;
			return {
				row: line.number - 1,
				column: start - line.from,
				text: message && source ? `${message} (${source})` : message || source,
				type: normalizeSeverity(diagnostic.severity),
			};
		})
		.filter((annotation) => annotation.text);
}

function clampPosition(pos, length) {
	if (typeof pos !== "number" || Number.isNaN(pos)) return 0;
	return Math.max(0, Math.min(pos, Math.max(0, length)));
}

export function normalizeIndex(value) {
	const number = Number(value);
	return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function normalizeSeverity(severity) {
	if (severity === "error" || severity === "fatal") return "error";
	return severity === "warn" || severity === "warning" ? "warning" : "info";
}
