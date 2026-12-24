import { readStream } from "./formats/sse";

const MIN_PAUSE = 100;

/**
 * Reads a model's answer to its end and tells what is there so far.
 * @param {Response} response
 * @param {{collect: Function, parse: Function}} format
 * @param {(draft: {text: string, thought?: string, toolCalls: object[]}) => void} onDraft
 * @returns {Promise<string>} the whole body
 */
export default function readLive(response, format, onDraft) {
	const type = response.headers?.get?.("content-type") || "";
	const isWhole = /application\/json|text\/html/i.test(type);
	if (!response.ok || isWhole || !response.body?.getReader) {
		return response.text();
	}
	const events = [];
	let next = 0;
	return readStream(response.body, (event) => {
		events.push(event);
		const started = performance.now();
		if (started < next) return;
		tell();
		// Putting a long answer together again and again must stay cheap.
		const cost = performance.now() - started;
		next = started + Math.max(MIN_PAUSE, 10 * cost);
	});

	function tell() {
		try {
			const data = format.collect(events);
			if (!data.error) onDraft(format.parse(data));
		} catch (error) {
			console.error(error);
		}
	}
}
