/**
 * The files a read_file call asks for.
 * @param {{path?: string, more_paths?: string[]}} [args] also of a bad call
 */
export default function pathsOf({ path, more_paths: more } = {}) {
	return [...new Set([path, more].flat())].filter(
		(it) => it && typeof it === "string",
	);
}
