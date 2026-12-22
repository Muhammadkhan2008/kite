import shorten, { MOST_SHORT } from "./shorten";

/** Fewest tokens an answer needs to be of use. */
const LEAST_ANSWER = 512;
/** Letters in a token of code, a little low to be on the safe side. */
const LETTERS = 3;
/** What a picture costs, about; its data is not read as text. */
const PICTURE_TOKENS = 1600;

const TOO_LONG =
	/context.{0,4}(length|window|size|limit)|(prompt|input|request|messages?)\b[^.]{0,50}\btoo (long|large)|reduce (the length|your (message|prompt|input))|(prompt length|token limit|input token count)|`?inputs`? tokens \+/i;
const ANSWER_ONLY = /max_(completion_|output_)?tokens/i;

const LIMITS = [
	/context (?:length|window|size|limit)\D{0,30}(\d+)/i,
	/\d tokens > (\d+)/,
	/\+ \d+ > (\d+)/,
	/(\d+) maximum context/i,
	/(?:prompt length|token limit|tokens allowed)\D{0,12}(\d+)/i,
	/\blimit:? (\d+)/i,
	/must be <= ?(\d+)/,
];
const INPUTS = [
	/ - (\d+)\)/,
	/(\d+) \+ \d+ >/,
	/(\d+)\)? (?:input tokens|`?inputs`? tokens|tokens > )/,
	/contains (\d+) tokens/i,
	/request \((\d+) tokens/i,
	/token count \((\d+)/i,
];

/**
 * What to change when a provider says the conversation is too long: ask for a
 * shorter answer when that is enough, else send less of the conversation.
 * @param {string} message
 * @param {import("./quirks").Quirks} quirks what the refused request used
 * @returns {Partial<import("./quirks").Quirks>|null}
 */
export default function learnLimit(message, quirks) {
	if (!isTooLong(message)) return null;
	const text = message.replace(/(\d),(?=\d{3})/g, "$1");
	const context = firstNumber(LIMITS, text);
	const answer = firstNumber([/(\d+) in the (?:completion|output)/], text);
	const asked = firstNumber([/requested:? (?:about )?(\d+)/i], text);
	const input = answer && asked ? asked - answer : firstNumber(INPUTS, text);
	const room = context && input ? context - input - 32 : 0;
	if (room >= LEAST_ANSWER && room !== quirks.room) return { context, room };
	if (context && context !== quirks.context) return { context, room: 0 };
	const squeeze = (quirks.squeeze || 0) + 1;
	return squeeze > MOST_SHORT ? null : { squeeze, room: 0 };
}

export function isTooLong(message) {
	return (
		TOO_LONG.test(message) &&
		(!ANSWER_ONLY.test(message) || /context/i.test(message))
	);
}

/**
 * The conversation and the answer's length as they fit the model.
 * @param {object} options
 * @param {import("agent/adapters").AgentMessage[]} options.messages
 * @param {string} options.fixed what is always sent: system text and tools
 * @param {number} options.maxTokens
 * @param {import("./quirks").Quirks} options.quirks
 */
export function fit({ messages, fixed, maxTokens, quirks }) {
	const { context, room, squeeze = 0 } = quirks;
	let level = squeeze;
	let fitted = shorten(messages, level);
	if (!context) {
		return {
			messages: fitted,
			maxTokens: Math.min(maxTokens, room || maxTokens),
		};
	}
	const least = Math.min(
		maxTokens,
		Math.max(LEAST_ANSWER, Math.floor(context / 4)),
	);
	const left = () => context - tokensIn(fitted) - fixed.length / LETTERS;
	// With `room` the provider counted itself, so nothing is estimated.
	while (!room && level < MOST_SHORT && left() < least) {
		fitted = shorten(messages, ++level);
	}
	return {
		messages: fitted,
		maxTokens: Math.min(maxTokens, room || Math.max(least, Math.floor(left()))),
	};
}

function tokensIn(messages) {
	let pictures = 0;
	const text = JSON.stringify(messages, (key, value) => {
		if (key !== "images") return value;
		pictures += value?.length || 0;
	});
	return text.length / LETTERS + pictures * PICTURE_TOKENS;
}

function firstNumber(patterns, text) {
	for (const pattern of patterns) {
		const match = pattern.exec(text);
		if (match) return Number(match[1]);
	}
	return 0;
}
