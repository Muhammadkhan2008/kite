import { testConnection } from "ai/client";
import aiConfig from "ai/config";
import { openRouterToolModels } from "ai/models";
import providers from "ai/providers";
import settingsPage from "components/settingsPage";
import toast from "components/toast";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import cloudPlans from "pages/cloudPlans";

const PERMISSION_LABELS = {
	ask: "Ask before every edit and command",
	edits: "Edit files freely, ask before commands",
	auto: "Full auto (no questions)",
};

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
		generation: "Generation",
		cloud: "Cloud",
	};

	const items = [
		{
			key: "enabled",
			text: "Enable AI features",
			checkbox: values.enabled,
			category: categories.byok,
		},
		{
			key: "provider",
			text: "Provider",
			value: provider.id,
			valueText: (id) => providers.find((item) => item.id === id)?.name || id,
			select: providers.map((item) => [item.id, item.name]),
			category: categories.byok,
		},
		{
			key: "apiKey",
			text: `${provider.name} API key`,
			info: aiConfig.hasKey(provider.id)
				? `Saved: ${maskKey(aiConfig.getKey(provider.id))} · stored only on this device`
				: provider.needsKey
					? "Required. Stored only on this device, never in settings.json."
					: "Optional for this provider.",
			chevron: true,
			category: categories.byok,
		},
		{
			key: "model",
			text: "Model",
			info: aiConfig.activeModel(),
			chevron: true,
			category: categories.byok,
		},
		{
			key: "baseUrl",
			text: "Endpoint URL",
			info: aiConfig.activeBaseUrl(),
			chevron: true,
			category: categories.byok,
		},
		{
			key: "getKey",
			text: "Get an API key",
			info: provider.keyUrl || "Not needed for this provider",
			link: provider.keyUrl,
			hidden: !provider.keyUrl,
			category: categories.byok,
		},
		{
			key: "test",
			text: "Test connection",
			info: "Sends a tiny request with your key",
			chevron: true,
			category: categories.byok,
		},
		{
			key: "permissionMode",
			text: "Agent permissions",
			value: values.permissionMode,
			valueText: (mode) => PERMISSION_LABELS[mode] || mode,
			select: Object.entries(PERMISSION_LABELS),
			info: "What the agent may do without asking you first",
			category: categories.agent,
		},
		{
			key: "agentInstructions",
			text: "Agent instructions",
			value: values.agentInstructions,
			valueText: (text) => text || "None",
			prompt: "Rules the agent always follows (style, stack, language…)",
			promptType: "textarea",
			category: categories.agent,
		},
		{
			key: "includeFileContext",
			text: "Send open file / selection as context",
			checkbox: values.includeFileContext,
			category: categories.generation,
		},
		{
			key: "temperature",
			text: "Temperature",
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
			value: values.systemPrompt,
			prompt: "System prompt",
			promptType: "textarea",
			category: categories.generation,
		},
		{
			key: "cloud",
			text: "AI Cloud subscription",
			info: "Coming soon — no key needed, synced chats, bigger models",
			icon: "cloud",
			chevron: true,
			category: categories.cloud,
		},
	];

	const page = settingsPage("AI Agent", items, callback, undefined, {
		preserveOrder: true,
		pageClassName: "detail-settings-page",
		listClassName: "detail-settings-list",
	});
	page.show();
	return page;

	async function callback(key, value) {
		switch (key) {
			case "enabled":
			case "includeFileContext":
			case "systemPrompt":
			case "permissionMode":
			case "agentInstructions":
				await aiConfig.update({ [key]: value });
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
					"text",
				);
				if (key === null || key === undefined) return;
				aiConfig.setKey(provider.id, key);
				toast(key ? "API key saved on this device" : "API key removed");
				reopen();
				break;
			}

			case "model":
				await chooseModel();
				reopen();
				break;

			case "baseUrl": {
				const url = await prompt(
					"Endpoint URL (empty = default)",
					aiConfig.activeBaseUrl(),
					"url",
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
				await runTest();
				break;

			case "cloud":
				cloudPlans();
				break;

			default:
				break;
		}
	}

	async function chooseModel() {
		const options = [
			...(await providerModels()),
			["__custom__", "Custom model id…"],
		];
		let model = await select("Model", options, {
			default: aiConfig.activeModel(),
		});
		if (model === "__custom__") {
			model = await prompt("Model id", aiConfig.activeModel(), "text");
		}
		if (!model) return;
		await aiConfig.update({
			models: { ...values.models, [provider.id]: model.trim() },
		});
	}

	async function providerModels() {
		const suggested = provider.models.map((model) => [model, model]);
		if (provider.id !== "openrouter") return suggested;
		loader.create("Models", "Loading models that support tools…");
		try {
			const models = await openRouterToolModels(aiConfig.activeBaseUrl());
			return [
				["openrouter/auto", "openrouter/auto · picks a model"],
				...models.map((model) => [
					model.id,
					`${model.id}${model.free ? " · free" : ""} · tools`,
				]),
			];
		} catch {
			return suggested;
		} finally {
			loader.destroy();
		}
	}

	function reopen() {
		page.hide();
		aiSettings();
	}
}

async function runTest() {
	loader.create("AI", "Testing connection…");
	try {
		const reply = await testConnection();
		toast(`✓ Connected — model replied: ${reply.trim().slice(0, 40)}`, 4000);
	} catch (error) {
		toast(`✗ ${error.message || error}`, 6000);
	} finally {
		loader.destroy();
	}
}

function maskKey(key) {
	if (key.length <= 8) return "••••";
	return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}
