import cloud from "ai/cloud";
import aiConfig from "ai/config";
import { openRouterToolModels, serverModels } from "ai/models";
import ollama, { isLocal } from "ai/ollama";
import providers from "ai/providers";
import { forgetQuirks } from "ai/quirks";
import testProvider, { describeTest } from "ai/testProvider";
import { bridgeItems, onBridgeItem } from "bridge/settings";
import settingsPage from "components/settingsPage";
import toast from "components/toast";
import alert from "dialogs/alert";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import servers from "mcp/servers";
import cloudPlans from "pages/cloudPlans";
import vms from "vm/vms";

const PERMISSION_LABELS = {
	plan: "Plan first, change nothing until you agree",
	ask: "Ask before every edit and command",
	edits: "Edit files freely, ask before commands",
	auto: "Full auto (no questions)",
};

/** The page on the screen. A change opens it again with the new values. */
let shown;

/**
 * AI Assistant settings: bring-your-own-key providers, model, generation
 * options and the upcoming cloud subscription.
 */
export default function aiSettings() {
	const values = aiConfig.value;
	const provider = aiConfig.activeProvider();
	const categories = {
		byok: "Bring your own key",
		agent: "Agent",
		tab: "AI Tab",
		generation: "Generation",
		cloud: "Cloud",
	};

	// Next to the provider it belongs to: signing in is the first thing to do.
	const account = {
		key: "cloud",
		text: "Kite Cloud",
		info: !cloud.isAvailable()
			? "Coming soon: use the agent without your own API key"
			: cloud.session()
				? `Signed in as ${cloud.session().login} · usage and account`
				: "Sign in to use the agent without your own API key",
		icon: "cloud",
		chevron: true,
		category: provider.cloud ? categories.byok : categories.cloud,
	};

	const items = [
		{
			key: "enabled",
			text: "Enable AI features",
			icon: "wand-sparkles",
			checkbox: values.enabled,
			category: categories.byok,
		},
		{
			key: "provider",
			text: "Provider",
			icon: "kite-agent",
			value: provider.id,
			valueText: (id) => providers.find((item) => item.id === id)?.name || id,
			select: providers
				.filter((item) => !item.cloud || cloud.isAvailable())
				.map((item) => [item.id, item.name]),
			category: categories.byok,
		},
		...(provider.cloud ? [account] : []),
		{
			key: "apiKey",
			text: `${provider.name} API key`,
			icon: "vpn_key",
			info: aiConfig.hasKey(provider.id)
				? `Saved: ${maskKey(aiConfig.getKey(provider.id))} · stored only on this device`
				: provider.needsKey
					? "Required. Stored only on this device, never in settings.json."
					: "Optional for this provider.",
			chevron: true,
			hidden: !!provider.cloud,
			category: categories.byok,
		},
		{
			key: "offline",
			text: "Offline AI (Ollama)",
			info: "Download a model and use AI without internet",
			icon: "phone_android",
			chevron: true,
			category: categories.byok,
		},
		{
			key: "model",
			text: "Model",
			icon: "brain",
			info: provider.cloud
				? `${aiConfig.activeModel()} · Kite Cloud`
				: aiConfig.activeModel() || "Choose one",
			chevron: true,
			category: categories.byok,
		},
		{
			key: "baseUrl",
			text: "Endpoint URL",
			icon: "link",
			info: aiConfig.activeBaseUrl(),
			chevron: true,
			hidden: !!provider.cloud,
			category: categories.byok,
		},
		{
			key: "getKey",
			text: "Get an API key",
			icon: "open_in_browser",
			info: provider.keyUrl || "Not needed for this provider",
			link: provider.keyUrl,
			hidden: !provider.keyUrl,
			category: categories.byok,
		},
		{
			key: "test",
			text: "Test connection",
			icon: "zap",
			info: "Asks the model something tiny and checks that the agent can use tools",
			chevron: true,
			category: categories.byok,
		},
		{
			key: "permissionMode",
			text: "Agent permissions",
			icon: "httpslock",
			value: values.permissionMode,
			valueText: (mode) => PERMISSION_LABELS[mode] || mode,
			select: Object.entries(PERMISSION_LABELS),
			info: "What the agent may do without asking you first",
			category: categories.agent,
		},
		{
			key: "agentInstructions",
			text: "Agent instructions",
			icon: "notes",
			value: values.agentInstructions,
			valueText: (text) => text || "None",
			prompt: "Rules the agent always follows (style, stack, language…)",
			promptType: "textarea",
			category: categories.agent,
		},
		{
			key: "projectRules",
			text: "Follow the project's rules",
			icon: "document-text-outline",
			info: "Reads AGENTS.md, CLAUDE.md, .cursorrules or .cursor/rules of the project before every task",
			checkbox: values.projectRules,
			category: categories.agent,
		},
		{
			key: "outsideTools",
			text: "Outside tools (MCP)",
			icon: "extension",
			info: "Lets the agent use other services, such as GitHub, a database or a browser. It works with the servers made for Cursor and Claude",
			value: outsideCount(),
			chevron: true,
			category: categories.agent,
		},
		{
			key: "skills",
			text: "Skills",
			icon: "lightbulb",
			info: "Instructions for kinds of jobs, such as a website or a bot. Kite has some; add your own",
			chevron: true,
			category: categories.agent,
		},
		{
			key: "connectors",
			text: "Connectors",
			icon: "apps",
			info: "Your accounts at GitHub, Supabase, Vercel, Notion and others, with a token you make there",
			chevron: true,
			category: categories.agent,
		},
		{
			key: "vms",
			text: "Cloud VMs",
			info: "Your own Linux servers. Switch the chat from Local to one of them, and the agent works there",
			icon: "cloud",
			value: vmCount(),
			chevron: true,
			category: categories.agent,
		},
		...bridgeItems(categories.agent),
		{
			key: "tabComplete",
			text: "Suggest code while typing (AI Tab)",
			icon: "keyboard_tab",
			info: provider.cloud
				? 'With Kite Cloud only on request, so your daily limit lasts: use "AI: Suggest code at cursor" or Alt+\\'
				: "Grey text at the cursor: take it with Tab or a tap. Sends the open file to your provider when you pause, and each suggestion costs one request",
			checkbox: values.tabComplete,
			category: categories.tab,
		},
		{
			key: "tabModel",
			text: "Model for suggestions",
			icon: "tune",
			value: aiConfig.tabModel() || "Choose one",
			info: "A small, fast model works best",
			chevron: true,
			category: categories.tab,
		},
		{
			key: "includeFileContext",
			text: "Send open file / selection as context",
			icon: "attach_file",
			checkbox: values.includeFileContext,
			category: categories.generation,
		},
		{
			key: "temperature",
			text: "Temperature",
			icon: "shuffle",
			value: values.temperature,
			prompt: "Temperature (0 – 2)",
			promptType: "number",
			promptOptions: {
				test: (value) => Number(value) >= 0 && Number(value) <= 2,
			},
			category: categories.generation,
		},
		{
			key: "maxTokens",
			text: "Max output tokens",
			icon: "format_size",
			value: values.maxTokens,
			prompt: "Max output tokens",
			promptType: "number",
			promptOptions: {
				test: (value) => Number(value) >= 64 && Number(value) <= 200000,
			},
			category: categories.generation,
		},
		{
			key: "systemPrompt",
			text: "System prompt",
			icon: "message-circle",
			value: values.systemPrompt,
			prompt: "System prompt",
			promptType: "textarea",
			category: categories.generation,
		},
		...(provider.cloud ? [] : [account]),
		{
			key: "cloudUrl",
			text: "Your own Kite Cloud server",
			icon: "link",
			value: values.cloudUrl,
			valueText: (url) => url || "Kite's server",
			prompt: "Address of a Kite Cloud server you run (empty = Kite's)",
			promptType: "url",
			category: categories.cloud,
		},
	];

	// Not the page the change was made on: that one can be an older one when a
	// slow phone was still saving the change before.
	shown?.hide();
	const page = settingsPage("AI Agent", items, callback, undefined, {
		preserveOrder: true,
		pageClassName: "detail-settings-page",
		listClassName: "detail-settings-list",
	});
	shown = page;
	page.onClose(() => {
		if (shown === page) shown = null;
	});
	page.show();
	return page;

	async function callback(key, value) {
		if (await onBridgeItem(key, value, reopen)) return;
		switch (key) {
			case "enabled":
			case "includeFileContext":
			case "projectRules":
			case "tabComplete":
			case "systemPrompt":
			case "permissionMode":
			case "agentInstructions":
				await aiConfig.update({ [key]: value });
				break;

			case "cloudUrl":
				await aiConfig.update({ cloudUrl: String(value || "").trim() });
				reopen();
				break;

			case "temperature":
			case "maxTokens":
				await aiConfig.update({ [key]: Number(value) });
				break;

			case "provider":
				await aiConfig.update({ provider: value });
				reopen();
				break;

			case "apiKey": {
				const key = await prompt(
					`${provider.name} API key (leave empty to remove)`,
					"",
					"password",
					{ allowEmpty: aiConfig.hasKey(provider.id) },
				);
				if (key === null || key === undefined) return;
				aiConfig.setKey(provider.id, key);
				toast(key ? "API key saved on this device" : "API key removed");
				reopen();
				break;
			}

			case "model":
				if (await pickModel()) reopen();
				break;

			case "tabModel":
				if (await pickModel("tabModels", aiConfig.tabModel())) reopen();
				break;

			case "baseUrl": {
				const url = await prompt(
					"Endpoint URL (empty = default)",
					values.baseUrls[provider.id] || "",
					"text",
					{
						allowEmpty: true,
						capitalize: false,
						placeholder: provider.baseUrl,
					},
				);
				if (url === null || url === undefined) return;
				const baseUrls = { ...values.baseUrls };
				if (url.trim() && url.trim() !== provider.baseUrl) {
					baseUrls[provider.id] = url.trim();
				} else {
					delete baseUrls[provider.id];
				}
				await aiConfig.update({ baseUrls });
				reopen();
				break;
			}

			case "test":
				if (aiConfig.needsModel() && !(await pickModel())) return;
				await runTest();
				break;

			case "outsideTools":
				acode.exec("open", "outside-tools");
				break;

			case "skills":
				acode.exec("open", "agent-skills");
				break;

			case "connectors":
				acode.exec("open", "connectors");
				break;

			case "vms":
				acode.exec("open", "cloud-vms");
				break;

			case "cloud":
				cloudPlans();
				break;

			case "offline":
				page.hide();
				acode.exec("open", "offline-ai");
				break;

			default:
				break;
		}
	}
}

function outsideCount() {
	const list = servers.list();
	const count = list.filter(({ enabled }) => enabled).length;
	return list.length ? `${count} of ${list.length} on` : "None";
}

function vmCount() {
	const active = vms.active();
	return active
		? `In use: ${active.name}`
		: String(vms.list().length || "None");
}

/** Not when the user left while the change was still being saved. */
function reopen() {
	if (shown) aiSettings();
}

async function runTest() {
	loader.create("Test connection", "Asking the model, then trying a tool…");
	// Start fresh: the provider may have changed since it was learned.
	forgetQuirks();
	let result;
	try {
		result = describeTest(await testProvider());
	} catch (error) {
		result = `✗ ${error.message || error}`;
	} finally {
		loader.destroy();
	}
	alert("Test connection", result);
}

function maskKey(key) {
	if (key.length <= 8) return "••••";
	return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

const SEARCH = "__search__";
const FREE_ONLY = "__free__";
const CUSTOM = "__custom__";

/**
 * Lets the user pick a model for the active provider. Long lists get a
 * search entry and, on OpenRouter, a "free only" filter.
 * @param {"models"|"tabModels"} [field] what the model is for
 * @param {string} [current]
 * @returns {Promise<boolean>} true when the model changed
 */
export async function pickModel(
	field = "models",
	current = aiConfig.activeModel(),
) {
	const provider = aiConfig.activeProvider();
	const all = await providerModels(provider);
	let shown = all;
	for (;;) {
		const extra = [];
		if (all.length > 12) extra.push([SEARCH, "🔍  Search models…"]);
		if (all.some((item) => item.free) && shown === all) {
			extra.push([FREE_ONLY, "Free models only"]);
		}
		const options = [...extra, ...shown.map((item) => [item.id, item.label])];
		if (!provider.cloud) options.push([CUSTOM, "Custom model id…"]);
		if (!options.length) {
			toast("Kite Cloud has no models yet");
			return false;
		}
		let model = await select("Model", options, {
			default: current,
		});
		if (model === SEARCH) {
			const query = (await prompt("Search models", "", "text"))?.trim();
			if (!query) continue;
			const words = query.toLowerCase().split(/\s+/);
			shown = all.filter((item) =>
				words.every((word) => item.id.toLowerCase().includes(word)),
			);
			if (!shown.length) {
				toast(`No model matches "${query}"`);
				shown = all;
			}
			continue;
		}
		if (model === FREE_ONLY) {
			shown = all.filter((item) => item.free);
			continue;
		}
		if (model === CUSTOM) {
			model = await prompt("Model id", current, "text");
		}
		if (!model?.trim()) return false;
		await aiConfig.update({
			[field]: { ...aiConfig.value[field], [provider.id]: model.trim() },
		});
		toast(`Model: ${model.trim()}`);
		return true;
	}
}

async function providerModels(provider) {
	if (provider.cloud) return cloudModels();
	const suggested = provider.models.map((id) => ({ id, label: id }));
	if (provider.id === "ollama") return ollamaModels(suggested);
	if (provider.id !== "openrouter") return listedModels(provider, suggested);
	loader.create("Models", "Loading models that support tools…");
	try {
		const models = await openRouterToolModels(aiConfig.activeBaseUrl());
		return [
			{ id: "openrouter/auto", label: "openrouter/auto · picks a model" },
			...models.map((model) => ({
				id: model.id,
				free: model.free,
				label: `${model.id}${model.free ? " · free" : ""} · tools`,
			})),
		];
	} catch {
		return suggested;
	} finally {
		loader.destroy();
	}
}

/** What the provider's own list says, with the suggested models first. */
async function listedModels(provider, suggested) {
	if (provider.format === "gemini") return suggested;
	const key = aiConfig.getKey(provider.id);
	if (!key && provider.needsKey) return suggested;
	loader.create("Models", `Loading the models of ${provider.name}…`);
	try {
		const ids = await serverModels(provider, aiConfig.activeBaseUrl(), key);
		const known = suggested.filter((item) => ids.includes(item.id));
		const names = known.map((item) => item.id);
		return ids.length
			? [
					...known,
					...ids
						.filter((id) => !names.includes(id))
						.map((id) => ({ id, label: id })),
				]
			: suggested;
	} catch {
		return suggested;
	} finally {
		loader.destroy();
	}
}

/** The models Kite Cloud offers now (falls back to the last known list). */
async function cloudModels() {
	loader.create("Models", "Loading Kite Cloud models…");
	try {
		await cloud.refresh();
	} catch {
		// offline: use the list saved last time
	} finally {
		loader.destroy();
	}
	return cloud.models().map((model) => ({
		id: model.id,
		label: model.label || model.id,
	}));
}

/** Models already downloaded to Ollama, then the suggested ones. */
async function ollamaModels(suggested) {
	const baseUrl = aiConfig.activeBaseUrl();
	if (!isLocal(baseUrl)) return suggested;
	try {
		await ollama.ensureRunning();
		const downloaded = await ollama.models();
		const names = downloaded.map((model) => model.name);
		return [
			...downloaded.map((model) => ({
				id: model.name,
				label: `${model.name} · downloaded`,
			})),
			...suggested.filter((item) => !names.includes(item.id)),
		];
	} catch {
		return suggested;
	}
}
