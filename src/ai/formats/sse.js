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
	if (!line.startsWith("data:")) return;
	const payload = line.slice(5).trim();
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
