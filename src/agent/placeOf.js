import realPlace from "lib/realPlace";
import { isSecretPath } from "./secrets";
import { resolvePath } from "./workspace";

/** The code of the error for a link that leads out of the project. */
export const LINK_OUT = "link-out";

/**
 * resolvePath() for the agent's file tools, which stay in the project without
 * asking: a link in it can lead somewhere else.
 * @param {{url: string}} workspace
 * @param {string} [path]
 * @returns {Promise<{url: string, relative: string, parts: string[], isSecret: boolean}>}
 */
export default async function placeOf(workspace, path) {
	const place = resolvePath(workspace, path);
	const real = await realPlace(workspace.url, place.url);
	if (leadsOut(real)) {
		const error = new Error(
			`${place.relative} is a link that leads out of the project, so the file tools do not follow it. If the task needs it, use run_command: the user decides about that.`,
		);
		throw Object.assign(error, { code: LINK_OUT });
	}
	const isSecret = isSecretPath(place.relative) || isSecretPath(real);
	return { ...place, isSecret };
}

/**
 * Where an entry of a folder's list leads.
 * @returns {Promise<{isOut: boolean, isSecret: boolean}>}
 */
export async function linkTarget(workspace, { url, isLink }) {
	if (!isLink) return { isOut: false, isSecret: false };
	try {
		const real = await realPlace(workspace.url, url);
		return { isOut: leadsOut(real), isSecret: isSecretPath(real) };
	} catch {
		// It leads nowhere.
		return { isOut: true, isSecret: false };
	}
}

function leadsOut(path) {
	return path === ".." || path.startsWith("../");
}
