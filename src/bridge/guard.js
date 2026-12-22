const LOCAL = /^(127\.0\.0\.1|localhost)(:\d+)?$/i;

/**
 * Who may talk to Kite. Every program on the phone can reach 127.0.0.1, and
 * so can web pages, so each request needs a key that only Kite's own terminal
 * (or an app the user connected) has.
 * @param {{headers?: Record<string, string>}} request
 * @param {{inside: string, outside?: string}} keys
 * @returns {{caller: "inside"|"outside"}|{status: number, message: string}}
 */
export default function guard({ headers = {} }, { inside, outside }) {
	// A web page always says where it comes from; terminals never do. A wrong
	// host is a page that points its own domain at this phone.
	if (headers.origin || !LOCAL.test(headers.host || "")) {
		return { status: 403, message: "Web pages cannot use this." };
	}
	const key = /^Bearer\s+(\S+)$/i.exec(headers.authorization || "")?.[1] || "";
	if (same(key, inside)) return { caller: "inside" };
	if (same(key, outside)) return { caller: "outside" };
	return {
		status: 401,
		message:
			"This key is not valid any more. Open a new terminal, or connect again in Kite's settings.",
	};
}

/** Takes the same time wherever the first difference is. */
function same(given, wanted) {
	if (!wanted || given.length !== wanted.length) return false;
	let difference = 0;
	for (let index = 0; index < wanted.length; index++) {
		difference |= given.charCodeAt(index) ^ wanted.charCodeAt(index);
	}
	return difference === 0;
}

/** @returns {string} 256 random bits */
export function newKey() {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		"",
	);
}
