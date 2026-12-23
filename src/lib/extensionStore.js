import Url from "utils/Url";
import { isVersionGreater } from "utils/version";
import bundledRegistry from "../../extensions/registry.json";
import brand from "./brand";

const CACHE_KEY = "kite.extensionRegistry";
/** How older versions of the list named the zips inside the app. */
const BUNDLED = "bundled:";
const GITHUB_REPO =
	/^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i;

/**
 * @typedef {object} StoreExtension
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {string} version
 * @property {string} repository GitHub "owner/repo"
 * @property {string} [download] direct link to the extension zip
 * @property {string} [icon]
 * @property {string} [author]
 * @property {string} [category]
 * @property {string} [license]
 * @property {string[]} [dependencies] ids of the extensions it needs
 */

export default { list, cached, find, resolveDownload, install, iconUrl };

/**
 * The store's extensions: the published registry when it can be reached,
 * otherwise the last copy that was downloaded, otherwise the bundled one.
 * @returns {Promise<StoreExtension[]>}
 */
async function list() {
	try {
		const response = await fetch(brand.extensionsRegistry, {
			cache: "no-store",
		});
		if (!response.ok) throw new Error(`Registry: HTTP ${response.status}`);
		const registry = await response.json();
		const extensions = withBundled(validate(registry));
		localStorage.setItem(CACHE_KEY, JSON.stringify(registry));
		return extensions;
	} catch (error) {
		console.warn("Extension registry unavailable, using a saved copy", error);
		return cached();
	}
}

/** @returns {StoreExtension[]} */
function cached() {
	try {
		const saved = JSON.parse(localStorage.getItem(CACHE_KEY));
		if (saved) return withBundled(validate(saved));
	} catch {
		// Fall through to the bundled copy.
	}
	return validate(bundledRegistry);
}

/**
 * @param {string} id
 * @returns {Promise<StoreExtension|undefined>}
 */
async function find(id) {
	return (await list()).find((extension) => extension.id === id);
}

/**
 * Turns what a user typed (owner/repo, a GitHub URL or a zip link) or a store
 * entry into a link to the extension's zip.
 * @param {string|StoreExtension} source
 * @returns {Promise<string>}
 */
async function resolveDownload(source) {
	if (typeof source === "object") {
		const { id, version, download } = source;
		if (shipped(id)?.version === version || download?.startsWith(BUNDLED)) {
			return Url.join(ASSETS_DIRECTORY, "extensions", `${id}.zip`);
		}
		return source.download || resolveDownload(source.repository);
	}
	const value = source.trim();
	if (/^(file|content):/.test(value)) return value;
	if (/^https?:/i.test(value) && !GITHUB_REPO.test(value)) return value;

	const match = GITHUB_REPO.exec(value);
	if (!match) throw new Error("Enter owner/repo, a GitHub link or a .zip link");
	const [, owner, repo] = match;
	const release = await fetch(
		`https://api.github.com/repos/${owner}/${repo}/releases/latest`,
	)
		.then((response) => (response.ok ? response.json() : null))
		.catch(() => null);
	const asset = release?.assets?.find((item) => /\.zip$/i.test(item.name));
	if (asset) return asset.browser_download_url;

	for (const branch of ["main", "master"]) {
		for (const file of ["plugin.zip", "dist.zip"]) {
			const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${file}`;
			const found = await fetch(url, { method: "HEAD" })
				.then((response) => response.ok)
				.catch(() => false);
			if (found) return url;
		}
	}
	throw new Error(
		`${owner}/${repo} has no release with a .zip. Ask its author to publish one.`,
	);
}

/**
 * Downloads and installs an extension.
 * @param {string|StoreExtension} source
 */
async function install(source) {
	const url = await resolveDownload(source);
	const { default: installPlugin } = await import("./installPlugin");
	await installPlugin(
		url,
		typeof source === "object" ? source.name : undefined,
	);
}

/**
 * Image URL for a store entry. Kite's own extensions ship their icons in the
 * app bundle.
 * @param {StoreExtension} extension
 */
function iconUrl(extension) {
	const { id, icon } = extension;
	return shipped(id) ? `extensions/icons/${id}.png` : icon || "";
}

/**
 * Adds the extensions that ship with this version of Kite where the given
 * list does not have them, or only an older one.
 * @param {StoreExtension[]} extensions
 */
function withBundled(extensions) {
	const ids = new Set(extensions.map((item) => item.id));
	return [
		...validate(bundledRegistry).filter((item) => !ids.has(item.id)),
		...extensions.map((item) => {
			const own = shipped(item.id);
			return own && !isVersionGreater(item.version, own.version) ? own : item;
		}),
	];
}

/** The copy of an extension inside the app: it installs without internet. */
function shipped(id) {
	return bundledRegistry.extensions.find((item) => item.id === id);
}

/** @returns {StoreExtension[]} */
function validate(registry) {
	const extensions = registry?.extensions;
	if (!Array.isArray(extensions)) throw new Error("Invalid extension registry");
	return extensions.filter(
		(item) =>
			typeof item?.id === "string" &&
			typeof item.name === "string" &&
			typeof item.repository === "string",
	);
}
