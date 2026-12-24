import cloud from "ai/cloud";
import settingsPage from "components/settingsPage";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import actionStack from "lib/actionStack";
import config from "lib/config";
import openFile from "lib/openFile";
import platform from "lib/platform";
import { bindPrivacyChoices } from "lib/privacyChoicesController.mjs";
import { requestProPurchase, restorePurchases } from "lib/removeAds";
import appSettings from "lib/settings";
import settings from "lib/settings";
import { showPrivacyOptions, subscribePrivacyState } from "lib/startAd";
import Changelog from "pages/changelog/changelog";
import plugins from "pages/plugins";
import Profile from "pages/profile/profile";
import themeSetting from "pages/themeSetting";
import helpers from "utils/helpers";
import About from "../pages/about";
import otherSettings from "./appSettings";
import backupRestore from "./backupRestore";
import editorSettings from "./editorSettings";
import filesSettings from "./filesSettings";
import formatterSettings from "./formatterSettings";
import lspSettings from "./lspSettings";
import previewSettings from "./previewSettings";
import scrollSettings from "./scrollSettings";
import searchSettings from "./searchSettings";
import terminalSettings from "./terminalSettings";

export default function mainSettings() {
	const title = strings.settings.capitalize();
	const categories = {
		core: strings["settings-category-core"],
		customization:
			strings["settings-category-customization"] || "Customization",
		tools: strings["settings-category-tools"] || "Tools",
		maintenance: strings["settings-category-maintenance"],
		aboutApp: strings["settings-category-about-acode"],
		supportApp: strings["settings-category-support-acode"],
	};
	const login = cloud.session()?.login;
	const items = [
		{
			key: "profile",
			text: login || "Account",
			icon: "account_circle",
			info: login
				? "Signed in to Kite Cloud"
				: "Sign in, your profile and connected providers",
			category: categories.core,
			chevron: true,
		},
		{
			key: "ai-settings",
			text: "AI Agent",
			icon: "kite-agent",
			info: "Bring your own key, models and agent permissions",
			category: categories.core,
			chevron: true,
		},
		{
			key: "app-settings",
			text: strings["app settings"],
			icon: "tune",
			info: strings["settings-info-main-app-settings"],
			category: categories.core,
			chevron: true,
		},
		{
			key: "editor-settings",
			text: strings["editor settings"],
			icon: "text_format",
			info: strings["settings-info-main-editor-settings"],
			category: categories.core,
			chevron: true,
		},
		{
			key: "terminal-settings",
			text: `${strings["terminal settings"]}`,
			icon: "terminal",
			info: strings["settings-info-main-terminal-settings"],
			category: categories.core,
			chevron: true,
		},
		{
			key: "preview-settings",
			text: strings["preview settings"],
			icon: "public",
			info: strings["settings-info-main-preview-settings"],
			category: categories.core,
			chevron: true,
		},
		{
			key: "theme",
			text: strings.theme,
			icon: "color_lenspalette",
			info: strings["settings-info-main-theme"],
			category: categories.customization,
			chevron: true,
		},
		{
			key: "uiStyle",
			text: "Interface style",
			icon: "apps",
			value: settings.value.uiStyle || "kite",
			valueText: (style) => (style === "classic" ? "Classic" : "Kite"),
			select: [
				["kite", "Kite"],
				["classic", "Classic"],
			],
			info: "Kite is the new design. Classic keeps the original look.",
			category: categories.customization,
		},
		{
			key: "formatter",
			text: strings.formatter,
			icon: "spellcheck",
			info: strings["settings-info-main-formatter"],
			category: categories.tools,
			chevron: true,
		},
		{
			key: "builtin-extensions",
			text: "Built-in extensions",
			icon: "apps",
			info: "Enable or disable the bundled extensions",
			category: categories.tools,
			chevron: true,
		},
		{
			key: "ai-cloud",
			text: "Kite Cloud",
			icon: "cloud",
			info: cloud.isAvailable()
				? "The agent without your own API key: plan, limits, sign-in"
				: "Coming soon",
			category: categories.tools,
			chevron: true,
		},
		{
			key: "plugins",
			text: strings["plugins"],
			icon: "extension",
			info: strings["settings-info-main-plugins"],
			category: categories.tools,
			chevron: true,
		},
		{
			key: "lsp-settings",
			text:
				strings?.lsp_settings ||
				strings["language servers"] ||
				"Language servers",
			icon: "zap",
			info: strings["settings-info-main-lsp-settings"],
			category: categories.tools,
			chevron: true,
		},
		{
			key: "backup-restore",
			text: `${strings.backup.capitalize()} & ${strings.restore.capitalize()}`,
			icon: "cached",
			info: strings["settings-info-main-backup-restore"],
			category: categories.maintenance,
			chevron: true,
		},
		{
			key: "editSettings",
			text: `${strings["edit"]} settings.json`,
			icon: "edit",
			info: strings["settings-info-main-edit-settings"],
			category: categories.maintenance,
			chevron: true,
		},
		{
			key: "reset",
			text: strings["restore default settings"],
			icon: "historyrestore",
			info: strings["settings-info-main-reset"],
			category: categories.maintenance,
			chevron: true,
		},
		{
			key: "about",
			text: strings.about,
			icon: "info",
			info: `Version ${BuildInfo.version}`,
			category: categories.aboutApp,
			chevron: true,
		},
		{
			key: "changeLog",
			text: `${strings["changelog"]}`,
			icon: "update",
			info: strings["settings-info-main-changelog"],
			category: categories.aboutApp,
			chevron: true,
		},
	];

	if (!config.HAS_PRO) {
		const aboutIndex = items.findIndex((item) => item.key === "about");
		items.splice(aboutIndex, 0, {
			key: "privacyChoices",
			text: strings["privacy choices"] || "Privacy choices",
			icon: "tune",
			info:
				strings["settings-info-main-privacy-choices"] ||
				"Manage your advertising privacy choices.",
			category: categories.aboutApp,
			chevron: true,
			hidden: true,
		});
	}

	if (!config.HAS_PRO) {
		const purchaseWarning =
			strings[
				platform.isIOS
					? "iap-pro-purchase-warning-ios"
					: "iap-pro-purchase-warning"
			];

		items.push({
			key: "removeads",
			text: strings["remove ads"],
			icon: "block",
			info: `${strings["settings-info-main-remove-ads"]}${!helpers.shouldAllowExternalPurchase() ? ` ${purchaseWarning}` : ""}`,
			category: categories.supportApp,
			chevron: true,
		});
	}

	if (platform.isIOS) {
		items.push({
			key: "restorePurchases",
			text: strings["restore purchases"] || "Restore purchases",
			icon: "cached",
			category: categories.supportApp,
			chevron: true,
		});
	}

	/**
	 * Callback for settings page for handling click event
	 * @this {HTMLElement}
	 * @param {string} key
	 */
	async function callback(key, value) {
		switch (key) {
			case "app-settings":
			case "backup-restore":
			case "editor-settings":
			case "preview-settings":
			case "terminal-settings":
			case "lsp-settings":
				appSettings.uiSettings[key].show();
				break;

			case "theme":
				themeSetting();
				break;

			case "uiStyle":
				await settings.update({ uiStyle: value }, false);
				break;

			case "profile":
				Profile();
				break;

			case "ai-settings":
			case "ai-cloud":
			case "builtin-extensions":
				acode.exec("open", key);
				break;

			case "about":
				About();
				break;

			case "privacyChoices":
				loader.create(
					strings["privacy choices"] || "Privacy Choices",
					strings["loading..."] || "Loading...",
				);
				try {
					await showPrivacyOptions();
				} catch (error) {
					console.warn("Unable to open AdMob Privacy Choices:", error);
					helpers.error(
						"Unable to open Privacy Choices. Check your connection and try again.",
					);
				} finally {
					loader.destroy();
				}
				break;

			case "plugins":
				plugins();
				break;

			case "formatter":
				formatterSettings();
				break;

			case "editSettings": {
				actionStack.pop();
				openFile(settings.settingsFile);
				break;
			}

			case "reset":
				const confirmation = await confirm(
					strings.warning,
					strings["restore default settings"],
				);
				if (confirmation) {
					await appSettings.reset();
					location.reload();
				}
				break;

			case "removeads":
				try {
					if (await requestProPurchase()) this.remove();
				} catch (error) {
					helpers.error(error);
				}
				break;

			case "restorePurchases":
				loader.create(
					strings["restore purchases"] || "Restore purchases",
					strings["loading..."],
				);
				try {
					const purchases = await restorePurchases();
					if (config.HAS_PRO) page.setItemVisibility("removeads", false);
					toast(
						purchases.length
							? strings["purchases restored"] || "Purchases restored"
							: strings["no purchases to restore"] || "No purchases to restore",
					);
				} catch (error) {
					helpers.error(error);
				} finally {
					loader.destroy();
				}
				break;

			case "changeLog":
				Changelog();
				break;

			default:
				break;
		}
	}

	const page = settingsPage(title, items, callback, undefined, {
		preserveOrder: true,
		pageClassName: "main-settings-page",
		listClassName: "main-settings-list",
	});
	if (!config.HAS_PRO) {
		bindPrivacyChoices({
			page,
			subscribe: subscribePrivacyState,
		});
	}
	page.show();

	appSettings.uiSettings["main-settings"] = page;

	const lazyPages = {
		"app-settings": otherSettings,
		"file-settings": filesSettings,
		"backup-restore": backupRestore,
		"editor-settings": editorSettings,
		"scroll-settings": scrollSettings,
		"search-settings": searchSettings,
		"preview-settings": previewSettings,
		"terminal-settings": terminalSettings,
		"lsp-settings": lspSettings,
	};

	const instantiated = {};

	for (const [key, initializer] of Object.entries(lazyPages)) {
		delete appSettings.uiSettings[key];
		Object.defineProperty(appSettings.uiSettings, key, {
			get() {
				if (!(key in instantiated)) {
					instantiated[key] = initializer();
					Object.defineProperty(appSettings.uiSettings, key, {
						value: instantiated[key],
						writable: true,
						configurable: true,
						enumerable: true,
					});
				}
				return instantiated[key];
			},
			set(val) {
				instantiated[key] = val;
				Object.defineProperty(appSettings.uiSettings, key, {
					value: val,
					writable: true,
					configurable: true,
					enumerable: true,
				});
			},
			configurable: true,
			enumerable: false,
		});
	}
}
