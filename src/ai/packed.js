import { gzip } from "pako/lib/deflate";

/**
 * A request for Kite Cloud with its body packed. The firewall in front of its
 * host takes code in a chat ("DROP TABLE", "../../etc/passwd") for an attack
 * and answers 403 with a page the app may not even read.
 * @param {RequestInit} init body: text
 * @returns {RequestInit}
 */
export default function packed(init) {
	return {
		...init,
		headers: { ...init.headers, "content-encoding": "gzip" },
		body: gzip(init.body),
	};
}
