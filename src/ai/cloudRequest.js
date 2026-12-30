/** Answers that a second try cannot change until someone changes something. */
const FINAL = new Set([
	"kite_maintenance",
	"kite_setup",
	"kite_quota",
	"kite_plan",
	"kite_model",
	"kite_blocked",
	"kite_signed_out",
]);

/**
 * What a model request to Kite Cloud carries beyond a provider's: one key
 * for the request and its retries, so a lost connection never counts twice,
 * and a stop that also ends it on the server. Other providers get nothing.
 * @param {import("./providers").AiProvider} provider
 * @param {AbortSignal} [signal]
 */
export default function cloudRequest(provider, signal) {
	if (!provider.cloud) return { headers: {}, answered() {}, end() {} };
	const key = requestKey();
	const stop = () => withCloud((cloud) => cloud.stopRequest(key));
	signal?.addEventListener("abort", stop, { once: true });
	return {
		headers: { "idempotency-key": key },
		/** Keeps "requests left today" current without asking the server. */
		answered: (response) =>
			withCloud((cloud) =>
				cloud.noteUsage(
					response.headers?.get?.("x-kite-usage"),
					response.headers?.get?.("x-kite-tokens"),
				),
			),
		end: () => signal?.removeEventListener("abort", stop),
	};
}

/** @returns {boolean} true when retrying by itself is pointless */
export function isFinal(code) {
	return FINAL.has(code);
}

/** The client is only needed by requests that go to Kite Cloud. */
function withCloud(run) {
	import("./cloud").then(({ default: cloud }) => run(cloud), console.error);
}

function requestKey() {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
