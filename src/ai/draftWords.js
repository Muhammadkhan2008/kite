const VERBS = { write_file: "Writing", edit_file: "Editing" };

/**
 * What the model does right now, from the part of its answer that arrived.
 * @param {{text: string, thought?: string, toolCalls: Array<{name: string, args: object}>}} draft
 * @returns {string} "" when there is nothing to say yet
 */
export default function draftWords({ text, thought, toolCalls }) {
	const call = toolCalls.at(-1);
	if (call) return callWords(call);
	if (text) return "Writing the answer";
	return thought ? "Thinking" : "";
}

/** Arguments that are not complete yet are one unfinished piece of JSON. */
function callWords({ name, args }) {
	const verb = VERBS[name];
	if (!verb) return "Preparing the next step";
	const raw = args.unparsedArguments ?? JSON.stringify(args);
	const path = /"path"\s*:\s*"((?:[^"\\]|\\.)+)"/.exec(raw)?.[1];
	if (!path) return `${verb} a file`;
	const lines = (raw.match(/\\n/g) || []).length;
	const file = path.split("/").pop();
	return lines > 1 ? `${verb} ${file} · ${lines} lines` : `${verb} ${file}`;
}
