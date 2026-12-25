import fsOperation from "fileSystem";
import { readText } from "./fileText";
import placeOf, { linkTarget } from "./placeOf";
import { isSecretPath } from "./secrets";

const MAX_SEARCH_FILES = 2000;
const MAX_MATCHES = 100;
const TEXT_LIMIT_BYTES = 300000;
export const IGNORED = new Set([
	".git",
	"node_modules",
	".gradle",
	"build",
	"dist",
	".next",
	"__pycache__",
	".venv",
	"venv",
	"target",
]);

/**
 * The agent's search_text tool. Always says how much it searched, so a
 * partial scan is never reported as "not in the project".
 */
export default async function searchText(
	args,
	{ workspace, signal, privateFiles },
) {
	const { url, relative } = await placeOf(workspace, args.path);
	const query = String(args.query || "");
	const pattern = args.regex
		? new RegExp(query, "i")
		: new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
	const scan = { files: [], locked: [], capped: false };
	const prefix = relative === "." ? "" : `${relative}/`;
	await collectFiles(workspace, url, prefix, scan);
	// With Kite Cloud, secret files are not searched (their lines would leave
	// the phone).
	if (privateFiles) {
		scan.files = scan.files.filter((file) => !file.isSecret);
	}
	const matches = [];
	let searched = 0;
	let skipped = 0;
	let stoppedAt = null;
	let truncated = false;
	for (const file of scan.files) {
		if (signal?.aborted) break;
		if (matches.length >= MAX_MATCHES) {
			stoppedAt = file.path;
			break;
		}
		let text;
		try {
			text = await readText(file.url);
		} catch {
			skipped++;
			continue;
		}
		if (text.length > TEXT_LIMIT_BYTES || text.includes("\0")) {
			skipped++;
			continue;
		}
		searched++;
		text.split("\n").forEach((line, index) => {
			if (!pattern.test(line)) return;
			if (matches.length >= MAX_MATCHES) {
				truncated = true;
				return;
			}
			matches.push(`${file.path}:${index + 1}: ${line.trim().slice(0, 200)}`);
		});
	}
	const notes = [
		`Searched ${searched} of ${scan.files.length} files in ${relative}.`,
	];
	if (skipped)
		notes.push(`${skipped} skipped (binary, too big or unreadable).`);
	if (scan.locked.length) {
		notes.push(
			`Folders that could not be read: ${scan.locked.slice(0, 10).join(", ")}.`,
		);
	}
	if (truncated || stoppedAt) {
		const where = stoppedAt ? `, before ${stoppedAt}` : "";
		notes.push(
			`TRUNCATED: showing the first ${MAX_MATCHES} matches only${where}. Narrow the query or path to see the rest.`,
		);
	}
	if (scan.capped) {
		notes.push(
			`INCOMPLETE: the project has more than ${MAX_SEARCH_FILES} files and the rest were not searched. Search a smaller folder with path before concluding something is missing.`,
		);
	}
	const partial =
		scan.capped ||
		scan.locked.length ||
		stoppedAt ||
		skipped ||
		signal?.aborted;
	let head = matches.join("\n");
	if (!searched && scan.files.length) {
		head = `No files could be searched. ${skipped} of ${scan.files.length} files were skipped, so this is not a "no matches" result.`;
	} else if (!matches.length) {
		head = partial ? "No matches in the files searched" : "No matches";
	}
	return `${head}\n\n${notes.join(" ")}`;
}

async function collectFiles(workspace, url, prefix, scan) {
	const entries = await fsOperation(url).lsDir();
	entries.sort((a, b) => naturalCompare(a.name, b.name));
	for (const entry of entries) {
		if (scan.files.length >= MAX_SEARCH_FILES) {
			scan.capped = true;
			return;
		}
		const { isOut, isSecret } = await linkTarget(workspace, entry);
		if (isOut) continue;
		if (entry.isDirectory) {
			if (!IGNORED.has(entry.name) && !entry.name.startsWith(".")) {
				const path = `${prefix}${entry.name}`;
				await collectFiles(workspace, entry.url, `${path}/`, scan).catch(() =>
					scan.locked.push(path),
				);
			}
		} else if (
			!/\.(png|jpe?g|gif|webp|ico|pdf|zip|jar|apk|so|woff2?|ttf|mp[34])$/i.test(
				entry.name,
			)
		) {
			const path = `${prefix}${entry.name}`;
			scan.files.push({
				url: entry.url,
				path,
				isSecret: isSecret || isSecretPath(path),
			});
		}
	}
}

function naturalCompare(a, b) {
	return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}
