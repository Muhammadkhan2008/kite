import { isSecretPath } from "./secrets";

export const ENV_FILE = /(^|\/)\.env(\.[\w-]+)?$/i;
/** Options that name what a search steps over. */
const STEPPED_OVER = /--exclude(?:-dir)?[= ](?:'[^']*'|"[^"]*"|\S+)/g;
/** These print a file in another form than its lines. */
const OTHER_FORM = /\b(?:base64|od|xxd|hexdump|gzip|openssl)\b/;
const GO_TO = /\bcd\s+(?:--\s+)?(?:'([^']+)'|"([^"]+)"|([^\s;&|)]+))/g;

/**
 * The secret files a shell command names.
 * @param {string} command
 * @param {string|null} root the project's path for the shell
 * @returns {{envFiles: string[], hasOther: boolean}} `envFiles`: where in the
 * project its .env files can be, to blank out their values; `hasOther`: it
 * can print something secret that nobody can look up
 */
export default function secretsInCommand(command, root) {
	const text = String(command || "").replace(STEPPED_OVER, " ");
	const words = text.split(/[\s"'`;|&<>()=]+/);
	const files = words.filter(isSecretPath);
	const envFiles = files.filter((file) => ENV_FILE.test(file));
	const folders = foldersOf(text, root);
	const isOfCommit =
		/\bgit\b/.test(text) &&
		words.some((word) => isSecretPath(word.split(":")[1]));
	return {
		envFiles: envFiles
			.flatMap((file) => folders.map((folder) => inProject(folder, file, root)))
			.filter((path) => path !== null),
		hasOther:
			isOfCommit ||
			envFiles.length < files.length ||
			(envFiles.length > 0 && OTHER_FORM.test(text)) ||
			envFiles.some((file) => inProject(folders.at(-1), file, root) === null),
	};
}

/**
 * @param {string|null} folder of the project, null is elsewhere
 * @param {string} path
 * @param {string|null} root
 * @returns {string|null} from the project, null when it is not in it
 */
export function inProject(folder, path, root) {
	const isWhole = path.startsWith("/");
	if (/^[~$]/.test(path) || (!isWhole && folder === null)) return null;
	if (isWhole && !(root && `${path}/`.startsWith(`${root}/`))) return null;
	const parts = [];
	const steps = isWhole ? path.slice(root.length) : `${folder}/${path}`;
	for (const part of steps.split("/")) {
		if (part === ".." && !parts.length) return null;
		if (part === "..") parts.pop();
		else if (part && part !== ".") parts.push(part);
	}
	return parts.join("/");
}

/** The project's folder, and the ones `cd` goes to. */
function foldersOf(text, root) {
	const folders = [""];
	for (const [, ...given] of text.matchAll(GO_TO)) {
		folders.push(inProject(folders.at(-1), given.find(Boolean), root));
	}
	return folders;
}
