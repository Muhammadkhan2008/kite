import { isSecretPath } from "agent/secrets";
import { activeLanguage } from "builtins/editorUtils";
import toast from "components/toast";
import { failureText } from "./agentEvents";
import chat from "./client";
import aiConfig from "./config";
import tidySuggestion from "./tidySuggestion";

const BEFORE = 6000;
const AFTER = 2000;
const MOST_TOKENS = 800;
/** After a failure the automatic requests rest, so typing is not disturbed. */
const REST = 60000;

const SYSTEM = [
	"You complete code while the user types. You get the file with the cursor marked as <cursor/>.",
	"Answer with only the text that belongs at the cursor, inside <insert></insert>, with exact spaces, tabs and line breaks.",
	"Do not repeat text that is already there. Do not explain and do not use Markdown.",
	"Finish the statement or the small block that was begun, at most 12 lines, in the style of the file. When nothing is missing, answer <insert></insert>.",
].join("\n");

let restUntil = 0;
let lastFailure = "";

/**
 * What the user probably types next, "" when there is nothing to suggest.
 * @param {object} options
 * @param {string} options.before the file up to the cursor
 * @param {string} options.after the file from the cursor
 * @param {AbortSignal} options.signal
 * @param {boolean} [options.asked] the user asked for it by hand
 */
export default async function tabComplete({ before, after, signal, asked }) {
	const { filename } = activeLanguage();
	const problem = refusal(filename, before);
	if (problem) {
		if (asked) toast(problem);
		return "";
	}
	if (!asked && (aiConfig.activeProvider().cloud || Date.now() < restUntil)) {
		return "";
	}
	try {
		const reply = await chat({
			messages: [{ role: "user", content: question(filename, before, after) }],
			signal,
			system: SYSTEM,
			model: aiConfig.tabModel(),
			settings: { temperature: 0, maxTokens: MOST_TOKENS },
		});
		lastFailure = "";
		const text = tidySuggestion(reply, before, after);
		if (!text && asked && !signal.aborted) toast("The AI has no suggestion");
		return text;
	} catch (error) {
		if (signal.aborted || error?.name === "AbortError") return "";
		tell(error, asked);
		return "";
	}
}

function refusal(filename, before) {
	if (!aiConfig.isReady()) return "Set up a provider in AI settings first";
	if (!aiConfig.tabModel()) return "Choose a model in AI settings first";
	if (isSecretPath(filename)) {
		return `${filename} looks like a secret file, so it is not sent to the AI`;
	}
	return before.trim() ? "" : "Write something first";
}

function question(filename, before, after) {
	return `File: ${filename}\n\n${before.slice(-BEFORE)}<cursor/>${after.slice(0, AFTER)}`;
}

function tell(error, asked) {
	restUntil = Date.now() + REST;
	const message = failureText(error);
	if (asked || message !== lastFailure) toast(`AI suggestions: ${message}`);
	lastFailure = message;
}
