import learnLimit from "./contextLimit";
import { routes } from "./endpoint";

const KEY = "ai.provider.quirks";
const MAX = 40;
/** Limits can change with the user's plan, so they are kept until Kite closes. */
const limits = new Map();
const NO =
	/not (be )?(support|allow|permit|enabl|accept|compatible)|n't support|unsupported|unrecognized|unknown|unexpected|invalid|extra (inputs|fields)|deprecated|only the default/i;

/**
 * What a provider and model need that the standard does not say. Learned from
 * their own error messages, so a request that was refused is sent again the
 * way they want it, and remembered for the next ones.
 * @typedef {object} Quirks
 * @property {"chat"|"responses"|"messages"} [api]
 * @property {string} [base] another base address than the one typed
 * @property {"max_completion_tokens"|"none"} [tokens]
 * @property {number} [cap] most output tokens it allows
 * @property {number} [room] what this conversation leaves for the answer
 * @property {number} [context] most tokens for a conversation with its answer
 * @property {number} [squeeze] how much of the conversation to leave out, 1 to 3
 * @property {boolean} [alternate] a result may not be followed by the user
 * @property {boolean} [noTemperature]
 * @property {boolean} [noCache] it does not know Claude's cache marks
 * @property {boolean} [noCount] it does not know how to be asked for the cost
 * @property {boolean} [stream] it only answers as a stream
 * @property {boolean} [whole] it cannot stream, or loses tool calls when it does
 * @property {boolean} [noSystem] no system message: put it in the first one
 * @property {boolean} [hears] it was checked that the system message arrives
 * @property {boolean} [textTools] no tool calling: tools are described in text
 * @property {boolean} [noPictures] the model cannot see pictures
 * @property {boolean} [noNull] message content may not be null or empty
 * @property {boolean} [fullSchemas] tools without arguments need one anyway
 * @property {boolean} [shortIds] tool call ids of nine letters and digits
 * @property {"none"|"always"} [reasoning] never or always send thoughts back
 */

/**
 * What is known about a provider's model, and what its refusals teach.
 * @param {import("./providers").AiProvider} provider
 * @param {string} base
 * @param {string} model
 * @param {boolean} [pictures] pictures are sent with this request
 */
export default function learner(provider, base, model, pictures = false) {
	let quirks = {
		...(!provider.cloud && loadQuirks(base, model)),
		...limits.get(`${base}|${model}`),
	};
	const seen = new Set([JSON.stringify(quirks)]);
	let lost = null;
	return {
		get quirks() {
			return quirks;
		},
		/** The refusal of the usual address, when others were tried after it. */
		get lost() {
			return lost;
		},
		/** @returns {boolean} true when it is worth asking again */
		adapt(failure) {
			const next = learn(failure, quirks, {
				base,
				model,
				format: provider.format,
				open: !!provider.editableUrl,
				cloud: !!provider.cloud,
				pictures,
			});
			const id = JSON.stringify(next);
			if (!next || seen.has(id)) return false;
			seen.add(id);
			if (next.api !== quirks.api || next.base !== quirks.base) {
				lost ??= failure;
			}
			quirks = next;
			return true;
		},
		/** @returns {boolean} false when it was already asked this way */
		use(change) {
			const next = { ...quirks, ...change };
			const id = JSON.stringify(next);
			if (seen.has(id)) return false;
			seen.add(id);
			quirks = next;
			return true;
		},
		/** The request worked: remember how. */
		keep() {
			const { room, squeeze, context, ...lasting } = quirks;
			const { noPictures } = lasting;
			if (context || noPictures) {
				limits.set(`${base}|${model}`, { context, noPictures });
			}
			if (!provider.cloud) saveQuirks(base, model, lasting);
		},
	};
}

/** @returns {Quirks} */
export function loadQuirks(base, model) {
	return { ...readAll()[`${base}|${model}`] };
}

/** Kept once a request worked with them. */
export function saveQuirks(base, model, quirks) {
	const all = readAll();
	const id = `${base}|${model}`;
	if (JSON.stringify(all[id] || {}) === JSON.stringify(quirks)) return;
	delete all[id];
	const entries = [...Object.entries(all), [id, quirks]].slice(-MAX);
	localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
}

export function forgetQuirks() {
	limits.clear();
	localStorage.removeItem(KEY);
}

/**
 * What to change before asking again, or null when the failure is final.
 * @param {ReturnType<typeof import("./failure").readFailure>} failure
 * @param {Quirks} quirks what was used for the refused request
 * @param {{base: string, model: string, format: string, open: boolean, cloud?: boolean, pictures?: boolean}} context
 *   open: any server may be behind the address, so other routes are tried;
 *   cloud: Kite's server already speaks the provider's way
 * @returns {Quirks|null}
 */
export function learn(failure, quirks, context) {
	const { status, message } = failure;
	if ([401, 402, 403].includes(status)) return null;
	// "Too large" for the tokens of a minute never passes by waiting.
	const waits = status === 429 && !/too large/i.test(message);
	const limit = waits ? null : learnLimit(message, quirks);
	if (limit) return { ...quirks, ...limit };
	if (status === 429) return null;
	if (context.pictures && isBlind(message) && !quirks.noPictures) {
		return { ...quirks, noPictures: true };
	}
	if (context.cloud) return null;
	// The gateway in front gave up on a long silence; a stream never has one.
	if ([504, 524].includes(status) && quirks.whole) {
		return { ...quirks, whole: false, stream: true };
	}
	const rules = [cache, count, tokens, sampling, whole, stream, tools, shape];
	for (const rule of rules) {
		const change = rule(message, quirks);
		if (change) return { ...quirks, ...change };
	}
	return context.format === "openai" ? route(failure, quirks, context) : null;
}

/** The model refuses pictures as such, not this one for its size or data. */
function isBlind(message) {
	if (/too (large|big)|exceed|process|base64|corrupt|decod/i.test(message)) {
		return false;
	}
	return /image|picture|vision|multi-?modal|modalit|content\b[^.]{0,60}\bstring/i.test(
		message,
	);
}

function cache(message, quirks) {
	return /cache_control/i.test(message) && !quirks.noCache
		? { noCache: true }
		: null;
}

function count(message, quirks) {
	return /stream_options|include_usage/i.test(message) && !quirks.noCount
		? { noCount: true }
		: null;
}

function tokens(message, quirks) {
	if (!/max_(completion_|output_)?tokens/i.test(message)) return null;
	const cap = tokenCap(message);
	if (cap && cap !== quirks.cap) return { cap };
	if (!quirks.tokens && /max_completion_tokens/i.test(message)) {
		return { tokens: "max_completion_tokens" };
	}
	return NO.test(message) && quirks.tokens !== "none"
		? { tokens: "none" }
		: null;
}

function tokenCap(message) {
	const match =
		/\[\s*\d+\s*,\s*(\d{3,7})\s*\]/.exec(message) ||
		/> (\d{3,7}), which is the maximum/i.exec(message) ||
		/(?:at most|less than or equal to|<=|not exceed|maximum(?: value| allowed)?(?: is| of|:)?)[^\d]{0,12}(\d{3,7})/i.exec(
			message,
		);
	return match ? Number(match[1]) : 0;
}

function sampling(message, quirks) {
	return /temperature/i.test(message) && !quirks.noTemperature
		? { noTemperature: true }
		: null;
}

function whole(message, quirks) {
	return !quirks.whole &&
		!quirks.stream &&
		/\bstream(ing|s|ed)?\b[^.]{0,60}(not (support|available|enabled|allowed|implemented)|unsupported|n't support)|(unsupported|does not support|doesn't support|cannot|can't)[^.]{0,30}\bstream/i.test(
			message,
		)
		? { whole: true }
		: null;
}

function stream(message, quirks) {
	return !quirks.stream &&
		/\bstream/i.test(message) &&
		!/stream_options/i.test(message) &&
		/must|only|require|need|set to true|non-?stream/i.test(message)
		? { stream: true }
		: null;
}

function tools(message, quirks) {
	if (
		/should be non-empty for OBJECT|properties[^.]{0,30}empty/i.test(message)
	) {
		return quirks.fullSchemas ? null : { fullSchemas: true };
	}
	if (/tool.?call.?id[\s\S]{0,120}length/i.test(message)) {
		return quirks.shortIds ? null : { shortIds: true };
	}
	const none =
		/support (tool|function)|(tools?|tool use|tool_choice|function.?call(ing|s)?|functions?)\b[^.]{0,60}(not (support|available|enabled|allowed)|unsupported|n't support)|(unsupported|unknown|unrecognized)[^.]{0,30}\btools?\b|enable-auto-tool-choice/i;
	return !quirks.textTools && none.test(message) ? { textTools: true } : null;
}

function shape(message, quirks) {
	if (/reasoning_content/i.test(message)) {
		const wanted = /missing|must be (passed|provided)|required/i.test(message);
		const reasoning = wanted ? "always" : "none";
		return quirks.reasoning === reasoning ? null : { reasoning };
	}
	if (/unexpected role|roles? must alternate/i.test(message)) {
		return quirks.alternate ? null : { alternate: true };
	}
	if (
		!quirks.noSystem &&
		/(system|developer)[^.]{0,40}(role|instruction|message|prompt)?[^.]{0,40}(not (support|enabl|allow)|unsupported|invalid)/i.test(
			message,
		)
	) {
		return { noSystem: true };
	}
	return !quirks.noNull &&
		/content[^.]{0,60}(null|none\b|required|empty|a (valid )?string)/i.test(
			message,
		)
		? { noNull: true }
		: null;
}

/** Another kind of API, or another address of the same server. */
function route({ status, message, page }, quirks, { base, model, open }) {
	const now = { api: quirks.api || "chat", base: quirks.base || base };
	const list = routes(base, model);
	const named = [
		["responses", /\/responses\b|responses api|not a chat model/i],
		["messages", /\/v1\/messages\b|messages api/i],
	].find(([api, words]) => api !== now.api && words.test(message))?.[0];
	if (named && !quirks.api) {
		return { ...quirks, ...list.find(({ api }) => api === named) };
	}
	const nowhere =
		page ||
		/not implemented|invalid url|unsupported (endpoint|path)|no route/i.test(
			message,
		) ||
		([404, 405, 501].includes(status) && !/model/i.test(message));
	if (!open || !nowhere) return null;
	const at = list.findIndex((o) => o.api === now.api && o.base === now.base);
	return at >= 0 && list[at + 1] ? { ...quirks, ...list[at + 1] } : null;
}

function readAll() {
	try {
		return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
	} catch {
		return {};
	}
}
