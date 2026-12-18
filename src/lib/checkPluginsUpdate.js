import fsOperation from "fileSystem";
import Url from "utils/Url";
import { isVersionGreater } from "utils/version";
import extensionStore from "./extensionStore";

/**
 * Lists installed extensions that have a newer version in the store.
 * @returns {Promise<string[]>} extension ids
 */
export default async function checkPluginsUpdate() {
	const [entries, store] = await Promise.all([
		fsOperation(PLUGIN_DIR).lsDir(),
		extensionStore.list(),
	]);
	const latest = new Map(store.map((item) => [item.id, item.version]));
	const updates = [];
	await Promise.allSettled(
		entries.map(async (entry) => {
			const plugin = await fsOperation(
				Url.join(entry.url, "plugin.json"),
			).readFile("json");
			const version = latest.get(plugin.id);
			if (version && isVersionGreater(version, plugin.version)) {
				updates.push(plugin.id);
			}
		}),
	);
	return updates;
}
