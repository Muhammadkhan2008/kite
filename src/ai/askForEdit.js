import { currentRules } from "agent/projectRules";
import { isSecretPath } from "agent/secrets";
import chat from "./client";
import aiConfig from "./config";
import { firstCodeBlock } from "./markdown";

const BEFORE = 4000;
const AFTER = 2000;
const OPEN = "<new_code>";
const CLOSE = "</new_code>";

const SYSTEM = [
	"You change code in an editor. You get one part of a file, what stands before and after it, and an instruction.",
	`Answer with the complete new version of that part between ${OPEN} and ${CLOSE}, and nothing else: no Markdown, no explanation.`,
	"Keep everything you were not asked to change exactly as it is, with its indentation, comments and empty lines. Do not repeat what stands before or after the part.",
	"Only when the instruction cannot be answered with code, answer with one short sentence and without the tags.",
].join("\n");

/** Why this file cannot go to the AI, or "". */
export function editRefusal(filename) {
	if (!aiConfig.isReady()) return "Set up a provider in AI settings first";
	if (aiConfig.needsModel()) return "Choose a model in AI settings first";
	return aiConfig.activeProvider().cloud && isSecretPath(filename)
		? `${filename} looks like a secret file, so it is not sent to Kite Cloud`
		: "";
}

/** The first message: the code and what to do with it. */
export function firstQuestion({ filename, range, instruction }) {
	const { doc, from, to, text } = range;
	const parts = [
		`File: ${filename}`,
		`Before the part:\n${doc.sliceString(Math.max(0, from - BEFORE), from)}`,
		`The part:\n<code>\n${text}\n</code>`,
		`After the part:\n${doc.sliceString(to, to + AFTER)}`,
	];
	if (!text) parts.push("The part is empty: write the new code for it.");
	parts.push(`Instruction: ${instruction}`);
	return parts.join("\n\n");
}

/**
 * @param {object} options
 * @param {import("./client").ChatMessage[]} options.messages
 * @param {string} options.text the code as it is now
 * @param {AbortSignal} options.signal
 * @param {(lines: number) => void} options.onProgress lines written so far
 * @returns {Promise<{reply: string, code?: string, message?: string}>} the new
 * code, or what the model said instead
 */
export default async function askForEdit({
	messages,
	text,
	signal,
	onProgress,
}) {
	const reply = await chat({
		messages,
		signal,
		system: SYSTEM,
		rules: await currentRules(),
		settings: {
			temperature: 0,
			maxTokens: Math.max(
				aiConfig.value.maxTokens || 0,
				Math.ceil(text.length / 2.5) + 1500,
			),
		},
		onToken(_, full) {
			const at = full.indexOf(OPEN);
			if (at >= 0) onProgress(full.slice(at).split("\n").length - 1);
		},
	});
	return { reply, ...readEdit(reply, text) };
}

/** @param {string} text the code before */
export function readEdit(reply, text) {
	const from = reply.indexOf(OPEN);
	const to = reply.lastIndexOf(CLOSE);
	if (from < 0) {
		if (!/```/.test(reply)) {
			const message = reply.trim();
			if (message) return { message };
			throw new Error("The model sent an empty answer");
		}
		return { code: withEnd(firstCodeBlock(reply), text) };
	}
	if (to < from) {
		throw new Error(
			"The answer was cut off. Select less code, or raise Max tokens in AI settings",
		);
	}
	const inside = reply
		.slice(from + OPEN.length, to)
		.replace(/^[ \t]*\r?\n/, "")
		.replace(/\r?\n[ \t]*$/, "");
	const isWrapped =
		/^```.*\n[^]*\n```$/.test(inside) && !text.startsWith("```");
	return { code: withEnd(isWrapped ? firstCodeBlock(inside) : inside, text) };
}

/** The line break at the end of a file is not the model's to drop. */
function withEnd(code, text) {
	const clean = code.replace(/\r\n?/g, "\n");
	return text.endsWith("\n") && !clean.endsWith("\n") ? `${clean}\n` : clean;
}
