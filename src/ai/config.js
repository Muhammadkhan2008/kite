import secrets, { SECRETS } from "lib/secrets";
import settings from "lib/settings";
import cloud from "./cloud";
import { DEFAULT_AI_SETTINGS } from "./defaults";
import tidyEndpoint from "./endpoint";
import providers, { getProvider } from "./providers";

const listeners = new Set();
secrets.onLate(() => notify());
/** Goes up on every permission-mode change, even A → B → A. */
let modeChanges = 0;

export default {
	get value() {
		return getAiSettings();
	},
	update,
	getKey,
	setKey,
	hasKey,
	activeProvider,
	providerName,
	ownProvider,
	connected,
	activeModel,
	needsModel,
	tabModel,
	activeBaseUrl,
	baseUrlOf,
	isReady,
	onChange,
	get modeChanges() {
		return modeChanges;
	},
};

function getAiSettings() {
	settings.value.ai = { ...DEFAULT_AI_SETTINGS, ...(settings.value.ai || {}) };
	return settings.value.ai;
}

async function update(partial) {
	if (
		"permissionMode" in partial &&
		partial.permissionMode !== getAiSettings().permissionMode
	) {
		modeChanges++;
	}
	const before = activeProvider();
	settings.value.ai = { ...getAiSettings(), ...partial };
	// Where "Use my own key instead" and signing out lead back to.
	if (activeProvider().cloud && !before.cloud) {
		settings.value.ai.ownProvider = before.id;
	}
	await settings.update(false);
	notify();
}

/**
 * API keys are encrypted by the phone and never go to settings.json, so they are not part of backups,
 * exported settings or the settings editor.
 */
function readKeys() {
	try {
		return JSON.parse(secrets.get(SECRETS.providerKeys) || "{}");
	} catch {
		return {};
	}
}

function getKey(providerId) {
	// Kite Cloud has no provider key: the account's session stands in for it.
	if (providerId === "kite-cloud") return cloud.session()?.token || "";
	return readKeys()[providerId] || "";
}

function setKey(providerId, key) {
	const keys = readKeys();
	if (key) keys[providerId] = key.trim();
	else delete keys[providerId];
	void secrets.set(SECRETS.providerKeys, JSON.stringify(keys));
	notify();
}

function hasKey(providerId) {
	return !!getKey(providerId);
}

function activeProvider() {
	return getProvider(getAiSettings().provider);
}

/** The active provider in few words: a server of one's own by its address. */
function providerName() {
	const provider = activeProvider();
	if (!provider.needsUrl) return provider.name;
	return activeBaseUrl().split("/")[2] || provider.name;
}

/** The user's own provider: the one from before Kite Cloud. */
function ownProvider() {
	const provider = activeProvider();
	if (!provider.cloud) return provider;
	const before = getAiSettings().ownProvider;
	return before ? getProvider(before) : (connected()[0] ?? getProvider());
}

/**
 * The user's own providers that are set up: with a saved key, the one in
 * use, and servers without a key whose address the user typed.
 */
function connected() {
	const { provider: active, baseUrls } = getAiSettings();
	return providers.filter(({ id, cloud: isCloud, needsKey, needsUrl }) => {
		if (isCloud) return false;
		if (hasKey(id) || (!needsKey && baseUrls[id])) return true;
		return !needsKey && !needsUrl && id === active;
	});
}

function activeModel() {
	const provider = activeProvider();
	if (provider.cloud)
		return cloud.chosenModel(getAiSettings().models[provider.id]);
	return getAiSettings().models[provider.id] || provider.defaultModel;
}

/** A server of one's own has no usual model: the user has to choose. */
function needsModel() {
	return !activeProvider().cloud && !activeModel();
}

/** The model that suggests code while typing. */
function tabModel() {
	return getAiSettings().tabModels[activeProvider().id] || activeModel();
}

function activeBaseUrl() {
	const provider = activeProvider();
	if (provider.cloud) return `${cloud.url()}/v1`;
	return baseUrlOf(provider);
}

/** The address of a provider, active or not. */
function baseUrlOf(provider) {
	const typed = getAiSettings().baseUrls[provider.id];
	if (typed && provider.format !== "gemini") return tidyEndpoint(typed);
	return (typed || provider.baseUrl).replace(/\/+$/, "");
}

function isReady() {
	const provider = activeProvider();
	if (provider.cloud) {
		return getAiSettings().enabled && cloud.isAvailable() && !!cloud.session();
	}
	const { enabled, baseUrls } = getAiSettings();
	if (!enabled || (provider.needsUrl && !baseUrls[provider.id])) return false;
	return !provider.needsKey || hasKey(provider.id);
}

function onChange(callback) {
	listeners.add(callback);
	return () => listeners.delete(callback);
}

function notify() {
	for (const callback of listeners) {
		try {
			callback();
		} catch (error) {
			console.error(error);
		}
	}
}
