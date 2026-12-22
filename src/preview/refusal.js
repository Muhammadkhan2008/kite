import { isSecretPath } from "agent/secrets";
import hasTraversalSegment from "utils/hasTraversalSegment";

const PHONE = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const GIT = /(^|\/)\.git(\/|$)/i;

/**
 * Why a preview server does not answer, or "" when it does. Every app on the
 * phone can ask it, and a website can through a name of its own that leads to
 * 127.0.0.1, so keys, .env files and Git's own folder are not served.
 * @param {{path: string, headers?: Record<string, string>}} request
 * @param {string} [name] the user's own name for this phone in previews
 * @returns {string}
 */
export default function refusal({ path, headers }, name = "localhost") {
	const host = headers?.host;
	if (host && !PHONE.test(host) && host.replace(/:\d+$/, "") !== name) {
		return `Asked as ${host}, which is not this phone`;
	}
	const file = String(path || "").replace(/^\/+/, "");
	if (hasTraversalSegment(file)) return "Outside of the project";
	if (GIT.test(file) || isSecretPath(file)) {
		return "It looks like a secret, so a preview does not show it";
	}
	return "";
}
