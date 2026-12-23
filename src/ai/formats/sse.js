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
