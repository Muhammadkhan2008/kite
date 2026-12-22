import fsOperation from "fileSystem";

/** Written for one command and removed by it: kite-cli-<time>.env and so on. */
const PATTERN = /^kite-(?:cli|token)-(\d+)\.env$/;
const YOUNG_MS = 60 * 1000;

/**
 * Removes key files left behind when a command was killed or Kite crashed
 * before the command could delete its own.
 * @returns {Promise<number>} how many were removed
 */
export default async function removeSecretFiles() {
	let removed = 0;
	const files = await fsOperation(DATA_STORAGE).lsDir();
	for (const file of files) {
		const match = PATTERN.exec(file.name);
		if (!match || Date.now() - Number(match[1]) < YOUNG_MS) continue;
		await fsOperation(file.url).delete();
		removed++;
	}
	return removed;
}
