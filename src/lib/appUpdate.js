import fsOperation from "fileSystem";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import brand from "lib/brand";
import settings from "lib/settings";

const LAST_CHECK = "kite.update.lastCheck";
const SKIPPED = "kite.update.skipped";
const DAY = 24 * 60 * 60 * 1000;

/**
 * Kite's own updates. A small JSON file in the repository names the newest
 * release; the APK comes from that GitHub release. Kite downloads it,
 * checks its SHA-256, and hands it to Android's installer, which also
 * checks that it is signed with the same key as the installed app.
 *
 * release/update.json:
 * {"version": "1.7.0", "versionCode": 1041, "notes": "…",
 *  "apk": {"url": "https://github.com/<repo>/releases/download/v1.7.0/Kite-1.7.0.apk",
 *          "sha256": "<64 hex>", "size": 33570181}}
 */
export default {
	feedUrl,
	fetchManifest,
	checkManifest,
	isNewer,
	check,
	install,
};

export function feedUrl() {
	return `https://raw.githubusercontent.com/${brand.releasesRepo}/main/release/update.json`;
}

/**
 * @typedef {{version: string, versionCode: number, notes: string, apk: {url: string, sha256: string, size: number}}} UpdateManifest
 */

/** @returns {Promise<UpdateManifest>} */
export async function fetchManifest() {
	const response = await httpGet(`${feedUrl()}?t=${Date.now()}`, "text");
	if (response.status !== 200) {
		throw new Error(`The update server answered HTTP ${response.status}`);
	}
	let data;
	try {
		data = JSON.parse(String(response.data));
	} catch {
		throw new Error("The update information could not be read");
	}
	return checkManifest(data);
}

/**
 * Accepts only a complete manifest whose APK comes from this app's own
 * GitHub releases.
 * @returns {UpdateManifest}
 */
export function checkManifest(data) {
	const prefix = `https://github.com/${brand.releasesRepo}/releases/download/`;
	const apk = data?.apk || {};
	if (
		typeof data?.version !== "string" ||
		!Number.isInteger(data?.versionCode) ||
		typeof apk.url !== "string" ||
		!apk.url.startsWith(prefix) ||
		!/^[0-9a-f]{64}$/.test(String(apk.sha256)) ||
		!Number.isInteger(apk.size) ||
		apk.size <= 0
	) {
		throw new Error("The update information is incomplete or not from Kite");
	}
	return {
		version: data.version,
		versionCode: data.versionCode,
		notes: String(data.notes || ""),
		apk: { url: apk.url, sha256: apk.sha256, size: apk.size },
	};
}

export function isNewer(manifest, versionCode) {
	return manifest.versionCode > Number(versionCode || 0);
}

/**
 * Looks for an update. Automatic checks run at most once a day and only
 * when the user turned them on; a manual check always runs and reports
 * "up to date" or the error.
 * @param {{manual?: boolean}} [options]
 */
export async function check({ manual = false } = {}) {
	if (!manual) {
		if (!settings.value.checkForAppUpdates || !navigator.onLine) return;
		const last = Number(localStorage.getItem(LAST_CHECK)) || 0;
		if (Date.now() - last < DAY) return;
	}
	let manifest;
	try {
		manifest = await fetchManifest();
		localStorage.setItem(LAST_CHECK, String(Date.now()));
	} catch (error) {
		if (manual)
			alert("Updates", `Could not check for updates: ${error.message}`);
		return;
	}
	const current = (await buildInfo()).versionCode;
	if (!isNewer(manifest, current)) {
		if (manual) alert("Updates", `${brand.name} is up to date.`);
		return;
	}
	if (
		!manual &&
		localStorage.getItem(SKIPPED) === String(manifest.versionCode)
	) {
		return;
	}
	const size = `${(manifest.apk.size / 1024 / 1024).toFixed(1)} MB`;
	const accepted = await confirm(
		`${brand.name} ${manifest.version}`,
		`${manifest.notes ? `${manifest.notes}\n\n` : ""}Download (${size}) and install now? Your projects and settings stay.`,
	);
	if (!accepted) {
		localStorage.setItem(SKIPPED, String(manifest.versionCode));
		return;
	}
	await install(manifest);
}

/**
 * Downloads the APK, checks its size and SHA-256, and opens the installer.
 * @param {UpdateManifest} manifest
 */
export async function install(manifest) {
	const dialog = loader.create(
		"Updating",
		`Downloading ${brand.name} ${manifest.version}…`,
	);
	const file = `${globalThis.CACHE_STORAGE.replace(/\/?$/, "/")}Kite-${manifest.version}.apk`;
	try {
		await download(manifest.apk.url, file);
		dialog.setMessage("Checking the download…");
		const bytes = await fsOperation(file).readFile();
		if (bytes.byteLength !== manifest.apk.size) {
			throw new Error(
				`the download is ${bytes.byteLength} bytes, expected ${manifest.apk.size}`,
			);
		}
		const hash = await sha256(bytes);
		if (hash !== manifest.apk.sha256) {
			throw new Error("the download does not match its SHA-256 checksum");
		}
		dialog.destroy();
		await openInstaller(file);
	} catch (error) {
		dialog.destroy();
		await fsOperation(file)
			.delete()
			.catch(() => {});
		const message = error?.message || String(error);
		if (message === "needs-permission") {
			alert(
				"Updates",
				`Allow "Install unknown apps" for ${brand.name} in the screen that opened, then check for updates again.`,
			);
			return;
		}
		alert("Updates", `The update was not installed: ${message}`);
	}
}

export async function sha256(bytes) {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

function download(url, file) {
	return new Promise((resolve, reject) => {
		globalThis.Bridge.http.downloadFile(url, {}, {}, file, resolve, (error) =>
			reject(new Error(error?.error || error?.message || "download failed")),
		);
	});
}

function openInstaller(file) {
	return new Promise((resolve, reject) => {
		globalThis.system.installApk(file, resolve, (error) =>
			reject(new Error(String(error))),
		);
	});
}

function buildInfo() {
	return new Promise((resolve) => {
		if (globalThis.BuildInfo?.versionCode) resolve(globalThis.BuildInfo);
		else resolve({ versionCode: 0 });
	});
}

function httpGet(url, responseType) {
	return new Promise((resolve, reject) => {
		globalThis.Bridge.http.sendRequest(
			url,
			{ method: "get", responseType, timeout: 20 },
			resolve,
			(error) =>
				error?.status
					? resolve(error)
					: reject(new Error(error?.error || "Network error")),
		);
	});
}
