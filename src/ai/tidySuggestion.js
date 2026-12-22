const MOST_LINES = 12;
const TO_THE_USER =
	/^\s*(sure|here|certainly|the|this|there|i|it|nothing|no)\b[^=(]*$/i;
const PAIRS = { ")": "(", "]": "[", "}": "{" };

/**
 * The text to put at the cursor, out of a chat model's answer. Models like to
 * repeat what stands before the cursor and what follows it.
 * @param {string} reply
 * @param {string} before the file up to the cursor
 * @param {string} after the file from the cursor
 */
export default function tidySuggestion(reply, before, after) {
	let text = content(reply.replace(/\r\n?/g, "\n"));
	text = withoutStart(text, before);
	text = withoutEnd(text, after);
	text = text.split("\n").slice(0, MOST_LINES).join("\n").trimEnd();
	return text.trim() ? text : "";
}

function content(reply) {
	const answer = reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
	const inside = /<insert>([\s\S]*?)(?:<\/insert>|$)/.exec(answer);
	const text = inside ? inside[1] : answer;
	const fenced = /^\s*```[^\n]*\n([\s\S]*?)(?:\n```|$)/.exec(text);
	if (fenced) return fenced[1];
	return inside || !TO_THE_USER.test(text) ? text : "";
}

/** Leaves out the begun line or word when the answer starts with it again. */
function withoutStart(text, before) {
	const line = before.slice(before.lastIndexOf("\n") + 1);
	const word = /[\w$]+$/.exec(line)?.[0] || "";
	if (line && text.startsWith(line)) return text.slice(line.length);
	const start = text.trimStart();
	for (const part of [line.trimStart(), word]) {
		if (part && start.startsWith(part)) return start.slice(part.length);
	}
	return text;
}

/** Leaves out closing brackets and quotes that already stand after the cursor. */
function withoutEnd(text, after) {
	if (isBalanced(text)) return text;
	for (let length = Math.min(text.length, after.length); length; length--) {
		const end = text.slice(-length);
		if (end.trim() && after.startsWith(end)) return text.slice(0, -length);
	}
	return text;
}

/** False when it closes a bracket or a quote it did not open. */
function isBalanced(text) {
	const open = [];
	let quote = "";
	for (let i = 0; i < text.length; i++) {
		const letter = text[i];
		if (letter === "\\") i++;
		else if (quote) quote = letter === quote ? "" : quote;
		else if (/["'`]/.test(letter)) quote = letter;
		else if (/[([{]/.test(letter)) open.push(letter);
		else if (PAIRS[letter] && open.pop() !== PAIRS[letter]) return false;
	}
	return !quote;
}
