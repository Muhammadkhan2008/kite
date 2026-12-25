/**
 * What an answer cost, in the provider's own count.
 * @typedef {object} Usage
 * @property {number} read tokens the model read, also those from its cache
 * @property {number} cached how many of them came from its cache
 * @property {number} written tokens it wrote, its thoughts included
 */

/**
 * @param {object} data an answer in any of the four formats
 * @returns {Usage|null} null when the provider does not say
 */
export default function readUsage(data) {
	const { usage, usageMetadata: gemini } = data;
	if (gemini) {
		return count(
			gemini.promptTokenCount,
			gemini.cachedContentTokenCount,
			sum(gemini.candidatesTokenCount, gemini.thoughtsTokenCount),
		);
	}
	if (!usage) return null;
	const isClaude =
		!("prompt_tokens" in usage) &&
		("cache_read_input_tokens" in usage ||
			"cache_creation_input_tokens" in usage);
	if (isClaude) {
		// Claude counts what it reads from the cache or puts there apart.
		const cached = usage.cache_read_input_tokens;
		return count(
			sum(usage.input_tokens, cached, usage.cache_creation_input_tokens),
			cached,
			usage.output_tokens,
		);
	}
	const details = usage.prompt_tokens_details || usage.input_tokens_details;
	return count(
		usage.prompt_tokens ?? usage.input_tokens,
		details?.cached_tokens ?? usage.prompt_cache_hit_tokens,
		usage.completion_tokens ?? usage.output_tokens,
	);
}

/** @returns {Usage} both together */
export function addUsage(one, other) {
	return {
		read: one.read + other.read,
		cached: one.cached + other.cached,
		written: one.written + other.written,
	};
}

/** "48k tokens read (39k from the cache), 1.1k written" */
export function usageText({ read, cached, written }) {
	const saved = cached ? ` (${short(cached)} from the cache)` : "";
	return `${short(read)} tokens read${saved}, ${short(written)} written`;
}

function count(read, cached, written) {
	const usage = {
		read: sum(read),
		cached: sum(cached),
		written: sum(written),
	};
	return usage.read || usage.written ? usage : null;
}

function sum(...numbers) {
	return numbers.reduce((all, it) => all + (Number(it) || 0), 0);
}

function short(tokens) {
	if (tokens < 1000) return String(tokens);
	const [size, unit] = tokens < 999_500 ? [1000, "k"] : [1_000_000, "M"];
	const value = tokens / size;
	return `${value.toFixed(value < 9.95 ? 1 : 0).replace(/\.0$/, "")}${unit}`;
}
