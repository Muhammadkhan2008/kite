/** Numbers and times as the Kite Cloud page shows them. */
export function formatTokens(value) {
	if (value >= 1000000)
		return `${(value / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
	if (value >= 1000) return `${Math.round(value / 1000)}k`;
	return String(value);
}

export function nextMidnightUtc() {
	const now = new Date();
	return new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
	);
}

/** In the phone's own time zone. */
export function localTime(date) {
	return date.toLocaleString([], {
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
	});
}
