const LIMIT = 500;
const PATIENCE_MS = 1500;
const WORKER = `onmessage = ({ data: [source, flags, text, limit] }) => {
	const matches = [];
	let more = false;
	for (const match of text.matchAll(new RegExp(source, flags))) {
		more = matches.length === limit;
		if (more) break;
		const groups = match.slice(1).map((group) => JSON.stringify(group ?? null));
		matches.push([match.index, match[0], groups]);
	}
	postMessage({ matches, more });
}`;

/**
 * Looks for matches in a worker: some patterns take hours on a short text,
 * and would freeze Kite, also the next time the page is opened.
 */
export default function findMatches() {
	let stop = () => {};

	return { start, stop: () => stop() };

	/** @returns {Promise<{matches: Array, more: boolean}|null>} null when a newer search came */
	function start(source, flags, text) {
		stop();
		return new Promise((resolve, reject) => {
			const known = flags.replace(/[^dgimsuyv]/g, "");
			const all = [...new Set(`${known}g`)].join("");
			new RegExp(source, all);
			const url = URL.createObjectURL(new Blob([WORKER]));
			const worker = new Worker(url);
			const timer = setTimeout(() => {
				reject(new Error("This pattern takes too long on this text"));
				stop();
			}, PATIENCE_MS);
			stop = () => {
				clearTimeout(timer);
				worker.terminate();
				URL.revokeObjectURL(url);
				resolve(null);
			};
			worker.onmessage = ({ data }) => {
				resolve(data);
				stop();
			};
			worker.onerror = ({ message }) => {
				reject(new Error(message));
				stop();
			};
			worker.postMessage([source, all, text, LIMIT]);
		});
	}
}
