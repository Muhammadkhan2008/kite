import { isRateLimit } from "./rateLimit";

/**
 * What went wrong, from the many shapes providers and relays answer in.
 * @param {number} status
 * @param {string} text the body
 * @param {any} data the body as JSON, or null
 * @returns {{status: number, message: string, code: string, page: boolean, attempt: string}}
 */
export function readFailure(status, text, data) {
	const body = Array.isArray(data) ? data[0] : data;
	const error = body?.error;
	const page = !data && /^\s*</.test(text);
	const said =
		(typeof error === "string" ? error : error?.message) ||
		body?.message ||
		body?.msg ||
		detail(body?.detail) ||
		body?.errors?.[0]?.message ||
		"";
	// OpenRouter puts the real reason of "Provider returned error" here.
	const raw = error?.metadata?.raw;
	const reason = typeof raw === "string" ? innerMessage(raw) : "";
	return {
		status,
		page,
		code: String(error?.code || error?.type || ""),
		message:
			[said, reason && !said.includes(reason) ? reason : ""]
				.filter(Boolean)
				.join(": ") || (page || data ? "" : text.slice(0, 300)),
		/** The broken tool call Groq shows with "tool_use_failed". */
		attempt: String(error?.failed_generation || ""),
	};
}

/**
 * Some servers answer 200 and put the failure in the body, or answer with
 * their web page when the address is not their API.
 * @returns {ReturnType<typeof readFailure>|null}
 */
export function hiddenFailure(text, data) {
	if (!data) {
		if (!/^\s*</.test(text)) return null;
		return {
			...readFailure(404, text, data),
			message: "This address answers with a web page, not with an AI API.",
		};
	}
	const answered = data.choices || data.output || data.content;
	if (!data.error || answered || data.candidates) return null;
	const code = Number(data.error.code || data.error.status);
	const failure = readFailure(code, text, data);
	if (code >= 400 && code < 600) return failure;
	const limited = isRateLimit(`${failure.code} ${failure.message}`);
	return { ...failure, status: limited ? 429 : 502 };
}

/** True when the provider only lets other companies' own apps in. */
export function refusesApp(message) {
	return /unauthorized client|client[^.]{0,20}not (allowed|supported|authorized|permitted)|only (allow|support|accept|available|for)[^.]{0,40}(claude code|codex|official client)|(claude code|codex)[^.]{0,20}(clients? only|only)/i.test(
		message,
	);
}

function detail(value) {
	if (typeof value === "string") return value;
	if (!Array.isArray(value)) return value?.message || "";
	return value
		.map((item) => `${(item.loc || []).join(".")}: ${item.msg || ""}`)
		.join("; ");
}

function innerMessage(raw) {
	try {
		const data = JSON.parse(raw);
		return readFailure(0, raw, data).message || raw.slice(0, 300);
	} catch {
		return raw.slice(0, 300);
	}
}
