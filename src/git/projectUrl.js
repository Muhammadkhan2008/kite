import Url from "utils/Url";

/** Where the editor finds a repository file, or null outside the project. */
export default function projectUrl({ prefix, workspace }, file) {
	if (!file.path.startsWith(prefix)) return null;
	return Url.join(workspace.url, file.path.slice(prefix.length));
}
