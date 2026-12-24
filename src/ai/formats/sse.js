/**
 * The events of a stream that was read whole.
 * @param {string} text
 * @returns {object[]|null} null when it is not a stream
 */
export default function readEvents(text) {
	if (!/^(data|event|id|retry)?:/m.test(text.slice(0, 2000))) return null;
	const events = [];
	for (const line of text.split(/\r?\n/)) readLine(line, (e) => events.push(e));
	return events.length ? events : null;
}

/**
 * Reads a stream while it arrives.
 * @param {ReadableStream<Uint8Array>} body
 * @param {(event: object) => void} onEvent
 * @returns {Promise<string>} all of it
 */
export async function readStream(body, onEvent) {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let whole = "";
	let line = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		const text = decoder.decode(value, { stream: true });
		whole += text;
		const lines = (line + text).split(/\r?\n/);
		line = lines.pop();
		for (const entry of lines) readLine(entry, onEvent);
	}
	if (line) readLine(line, onEvent);
	return whole;
}

/** @param {(event: object) => void} onEvent */
export function readLine(line, onEvent) {
	// Some relays put their error into the stream as it is, without "data:".
	if (!/^(data:|\{)/.test(line)) return;
	const payload = line.replace(/^data:/, "").trim();
	if (!payload || payload === "[DONE]") return;
	let event;
	try {
		event = JSON.parse(payload);
	} catch {
		// keep-alive comments and partial frames are not JSON
		return;
	}
	if (event && typeof event === "object") onEvent(event);
}
