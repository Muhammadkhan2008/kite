import complete from "agent/adapters";
import aiConfig from "./config";
import { loadQuirks, saveQuirks } from "./quirks";

/** The user waits for this, once per model. */
const PATIENCE = 30_000;
/** Models that were asked since Kite started, also when no answer came. */
const asked = new Set();

/**
 * Some resellers drop the system message without a word, and with it every
 * rule the agent works by. So the model is asked for something only that
 * message says. When it does not know it, the rules go into the first message
 * from now on, where every model reads them.
 * @param {AbortSignal} [signal]
 * @returns {Promise<boolean>} true when the message does not arrive
 */
export default async function dropsSystem(signal) {
	if (!isTyped()) return false;
	const limit = new AbortController();
	const stop = () => limit.abort();
	const timer = setTimeout(stop, PATIENCE);
	signal?.addEventListener("abort", stop);
	const name = `mango-${Math.floor(1000 + Math.random() * 9000)}`;
	try {
		const { text } = await complete({
			system: `The user's project is called "${name}".`,
			messages: [
				{
					role: "user",
					content:
						"What is my project called? Answer with its name only, or with NONE if nobody told you.",
				},
			],
			tools: [],
			signal: limit.signal,
			// A busy provider has to wait for the task, not for this.
			onRetry: stop,
		});
		const isDropped = !text.includes(name);
		const at = modelNow();
		const found = isDropped ? { noSystem: true } : { hears: true };
		saveQuirks(...at, { ...loadQuirks(...at), ...found });
		return isDropped;
	} catch {
		// The task itself says what is wrong with the provider.
		return false;
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener("abort", stop);
	}
}

/** Before the agent's first step with a model. */
export async function checkSystemOnce(signal) {
	if (!isTyped()) return;
	const at = modelNow();
	const id = at.join("|");
	const { noSystem, hears } = loadQuirks(...at);
	if (noSystem || hears || asked.has(id)) return;
	asked.add(id);
	await dropsSystem(signal);
	if (signal?.aborted) asked.delete(id);
}

/** The well-known providers all read the system message. */
function isTyped() {
	return !!aiConfig.activeProvider?.()?.needsUrl && aiConfig.isReady();
}

function modelNow() {
	return [aiConfig.activeBaseUrl(), aiConfig.activeModel()];
}
