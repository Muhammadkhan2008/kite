import fsOperation from "fileSystem";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import purchaseListener from "handlers/purchase";
import JSZip from "jszip";
import helpers from "utils/helpers";
import Url from "utils/Url";
import { isVersionGreater } from "utils/version";
import config from "./config";
import formatDownloadProgress from "./downloadProgress";
import extensionStore from "./extensionStore";
import InstallState from "./installState";
import { LOADED_PLUGINS, loadPluginWithTimeout } from "./loadPlugins";
import platform from "./platform";
import unzipInto from "./unzip";

/** @type {import("dialogs/loader").Loader} */
let loaderDialog;
/** @type {Array<() => Promise<void>>} */
let depsLoaders;
/** Rejects when the user taps Cancel. */
let cancelled;

/**
 * Installs a plugin.
 * @param {string} id
 * @param {string} name
 * @param {string} purchaseToken
 * @param {boolean} isDependency
 */
export default async function installPlugin(
	id,
	name,
	purchaseToken,
	isDependency,
) {
	if (!isDependency) {
		let cancel;
		cancelled = new Promise((resolve, reject) => {
			cancel = () => reject(new Error(strings.cancelled));
		});
		// Nothing may be waiting for it when it happens.
		cancelled.catch(() => {});
		loaderDialog = loader.create(name || "Plugin", strings.installing, {
			timeout: 6000,
			oncancel: cancel,
		});
		depsLoaders = [];
	}

	let pluginDir;
	let pluginUrl;
	let state;
	let unzipped;
	let isNew;
	let wasLoaded;
	let starting = false;

	try {
		if (!(await fsOperation(PLUGIN_DIR).exists())) {
			await fsOperation(DATA_STORAGE).createDirectory("plugins");
		}
	} catch (error) {
		window.log("error", error);
	}

	if (!/^(https?|file|content):/.test(id)) {
		pluginUrl = Url.join(
			config.API_BASE,
			"plugin/download/",
			// A new id for each download: the phone's own would follow its user.
			`${id}?device=${helpers.uuid()}`,
		);
		if (purchaseToken) pluginUrl += `&token=${purchaseToken}`;
		pluginUrl += `&package=${BuildInfo.packageName}`;
		pluginUrl += `&version=${device.version}`;

		pluginDir = Url.join(PLUGIN_DIR, id);
	} else {
		pluginUrl = id;
	}

	try {
		if (!isDependency) loaderDialog.show();

		let download;
		if (
			pluginUrl.includes(config.API_BASE) ||
			pluginUrl.startsWith("file:") ||
			pluginUrl.startsWith("content:")
		) {
			// Use fsOperation for Kite registry URL
			download = fsOperation(pluginUrl).readFile(undefined, (loaded, total) => {
				loaderDialog.setMessage(formatDownloadProgress(loaded, total));
			});
		} else {
			// Bridge http plugin for others
			download = new Promise((resolve, reject) => {
				Bridge.http.sendRequest(
					pluginUrl,
					{
						method: "GET",
						responseType: "arraybuffer",
					},
					(response) => {
						resolve(response.data);
						loaderDialog.setMessage(`${strings.loading} 100%`);
					},
					({ status, error }) => {
						const why = status > 0 ? `HTTP ${status}` : error;
						reject(new Error(`The download did not work: ${why}`));
					},
				);
			});
		}

		const plugin = await unlessCancelled(download);
		const zip = await readZip(plugin);

		if (!zip.files["plugin.json"]) {
			throw new Error(strings["invalid plugin"]);
		}

		/** @type {{ dependencies: string[] }} */
		const pluginJson = JSON.parse(await zip.files["plugin.json"].async("text"));

		/** patch main in manifest */
		if (!zip.files[pluginJson.main]) {
			pluginJson.main = "main.js";
		}

		/** patch icon in manifest */
		if (!zip.files[pluginJson.icon]) {
			pluginJson.icon = "icon.png";
		}

		/** patch readme in manifest */
		if (!zip.files[pluginJson.readme]) {
			pluginJson.readme = "readme.md";
		}

		if (!zip.files[pluginJson.main]) {
			throw new Error(strings["invalid plugin"]);
		}

		if (!isDependency && pluginJson.dependencies) {
			await installDependencies(pluginJson.dependencies);
		}

		if (!pluginDir) {
			pluginJson.source = pluginUrl;
			id = pluginJson.id;
			// The id is the name of its folder, so it must not lead out of it.
			if (!/^(?!\.+$)[^/\\]+$/.test(id || "")) {
				throw new Error(strings["invalid plugin"]);
			}
			pluginDir = Url.join(PLUGIN_DIR, id);
		}

		wasLoaded = LOADED_PLUGINS.has(id);
		state = await InstallState.new(id);
		isNew = !(await fsOperation(pluginDir).exists());
		if (isNew) await fsOperation(PLUGIN_DIR).createDirectory(id);

		unzipped = unzipInto(pluginDir);
		const { skipped } = await unzipped.write(zip, {
			replace: new Map([["plugin.json", JSON.stringify(pluginJson)]]),
			onfile: async (path, data) => {
				await unlessCancelled();
				await state.record(path, data);
			},
		});
		if (skipped.length) {
			console.warn("Left out absolute paths of the archive:", skipped);
		}

		if (isDependency) {
			depsLoaders.push(() =>
				start().catch(async (error) => {
					await putBack(true);
					throw error;
				}),
			);
			return;
		}
		for (const load of depsLoaders) await load();
		await unlessCancelled();
		await start();
	} catch (err) {
		console.error("plugin install error", err);
		await putBack(starting);
		throw err;
	} finally {
		if (!isDependency) {
			loaderDialog.destroy();
		}
	}

	async function start() {
		starting = true;
		await loadPluginWithTimeout(id, true);
		await state.save();
		await deleteRedundantFiles(pluginDir, state).catch(console.error);
	}

	/** A failed update leaves the version that worked, also running. */
	async function putBack(wasStarted) {
		if (!pluginDir || isNew === undefined) return;
		try {
			if (isNew) {
				await state.clear();
				await fsOperation(pluginDir).delete();
				return;
			}
			await unzipped?.undo();
			if (wasStarted && wasLoaded) await loadPluginWithTimeout(id);
		} catch (error) {
			console.error("Cleanup failed:", error);
		}
	}
}

/** Waits for the work, or throws once the user tapped Cancel. */
function unlessCancelled(work) {
	return Promise.race([cancelled, work]);
}

async function readZip(data) {
	try {
		return await new JSZip().loadAsync(data);
	} catch (error) {
		console.error(error);
		throw new Error("This is not a zip file, or only a part of it arrived.");
	}
}

/** Asks for and installs what an extension needs and is not there yet. */
async function installDependencies(ids) {
	const needed = await resolveDepsManifest(ids);
	const manifests = needed.filter(
		({ id }, index) => needed.findIndex((other) => other.id === id) === index,
	);
	if (!manifests.length) return;

	const title =
		manifests.length > 1
			? "Kite wants to install the following dependencies:"
			: "Kite wants to install the following dependency:";
	const names = manifests.map((value) => value.name).join(", ");
	const agreed = await confirm(
		"Installer Notice",
		`${title}<br /><br />${names}`,
		true,
	);
	if (!agreed) throw new Error(strings.cancelled);

	for (const manifest of manifests) {
		if (await resolveDep(manifest)) throw new Error(strings.failed);
	}
}

/**
 * Resolves Dependencies Manifest with given ids.
 * @param {string[]} deps dependencies
 */
async function resolveDepsManifest(deps) {
	const resolved = [];
	for (const dependency of deps) {
		const remoteDependency =
			(await fromOwnStore(dependency)) ||
			(await fsOperation(config.API_BASE, `plugin/${dependency}`)
				.readFile("json")
				.catch(() => null));

		if (!remoteDependency)
			throw new Error(`Unknown plugin dependency: ${dependency}`);

		const version = await getInstalledPluginVersion(remoteDependency.id);
		if (version && !isVersionGreater(remoteDependency?.version, version))
			continue;

		if (remoteDependency.dependencies) {
			const manifests = await resolveDepsManifest(
				remoteDependency.dependencies,
			);
			resolved.push(...manifests);
		}

		resolved.push(remoteDependency);
	}

	/**
	 *
	 * @param {string} id
	 * @returns {Promise<string>} plugin version
	 */
	async function getInstalledPluginVersion(id) {
		if (await fsOperation(PLUGIN_DIR, id).exists()) {
			const plugin = await fsOperation(PLUGIN_DIR, id, "plugin.json").readFile(
				"json",
			);
			return plugin.version;
		}
	}

	return resolved;
}

/** @param {string} id */
async function fromOwnStore(id) {
	const extension = await extensionStore.find(id);
	if (!extension) return null;
	return {
		...extension,
		zip: await extensionStore.resolveDownload(extension),
	};
}

/** Resolve dependency
 * @param {object} manifest
 * @returns {Promise<boolean>} has error
 */
async function resolveDep(manifest) {
	if (manifest.zip) {
		showInstalling(manifest.name);
		await installPlugin(manifest.zip, undefined, undefined, true);
		return false;
	}

	let purchaseToken;
	let product;
	let isPaid = false;

	isPaid = manifest.price > 0;
	if (platform.pluginPurchases) {
		[product] = await helpers.promisify(iap.getProducts, [manifest.sku]);
		if (product) {
			const purchase = await getPurchase(product.productId);
			purchaseToken = purchase?.purchaseToken;
		}
	}

	const accountOwned = !platform.pluginPurchases && manifest.owned;
	if (isPaid && !purchaseToken && !accountOwned) {
		if (!platform.pluginPurchases)
			throw new Error(strings["product not available"]);
		if (!product) throw new Error("Product not found");
		const apiStatus = await helpers.checkAPIStatus();

		if (!apiStatus) {
			alert(strings.error, strings.api_error);
			return true;
		}

		iap.setPurchaseUpdatedListener(
			...purchaseListener(onpurchase, onerror, product.productId),
		);
		loaderDialog.setMessage(strings["loading..."]);
		await helpers.promisify(iap.purchase, product.productId);

		async function onpurchase(e) {
			const purchase = await getPurchase(product.productId);
			await fetch(Url.join(config.API_BASE, "plugin/order"), {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					id: manifest.id,
					token: purchase?.purchaseToken,
					package: BuildInfo.packageName,
				}),
			});
			purchaseToken = purchase?.purchaseToken;
		}

		async function onerror(error) {
			throw error;
		}
	}

	showInstalling(manifest.name);
	await installPlugin(manifest.id, undefined, purchaseToken, true);

	async function getPurchase(sku) {
		const purchases = await helpers.promisify(iap.getPurchases);
		const purchase = purchases.find((p) => p.productIds.includes(sku));
		return purchase;
	}
}

function showInstalling(name) {
	loaderDialog.setMessage(
		`${strings.installing.replace("...", "")} ${name}...`,
	);
}

/**
 *
 * @param {string} dir
 * @param {Array<string>} files
 */
async function listFileRecursive(dir, files) {
	for (const child of await fsOperation(dir).lsDir()) {
		const fileUrl = Url.join(dir, child.name);
		if (child.isDirectory) {
			await listFileRecursive(fileUrl, files);
		} else {
			files.push(fileUrl);
		}
	}
}

/** Removes what the new version no longer has. */
async function deleteRedundantFiles(pluginDir, state) {
	/** @type {string[]} */
	let files = [];
	await listFileRecursive(pluginDir, files);

	for (const file of files) {
		if (!state.exists(file.replace(`${pluginDir}/`, ""))) {
			await fsOperation(file).delete();
		}
	}
}
