import settingsPage from "components/settingsPage";
import openTerminals from "components/terminal/openTerminals";
import { getTerminalSettings } from "components/terminal/terminalDefaults";
import TerminalThemeManager from "components/terminal/terminalThemeManager";
import alert from "dialogs/alert";
import fonts from "lib/fonts";
import platform from "lib/platform";
import appSettings from "lib/settings";
import {
	backupTerminal,
	restoreTerminal,
	uninstallTerminal,
} from "./terminalBackup";

export default function terminalSettings() {
	const title = strings["terminal settings"];
	const values = appSettings.value;
	const categories = {
		permissions: strings["settings-category-permissions"],
		display: strings["settings-category-display"],
		cursor: strings["settings-category-cursor"],
		session: strings["settings-category-session"],
		maintenance: strings["settings-category-maintenance"],
	};

	const terminalValues = getTerminalSettings();

	if (platform.localExecution) {
		Executor.setProotDebug(terminalValues.prootDebug);
		Executor.BackgroundExecutor.setProotDebug(terminalValues.prootDebug);
	}

	const items = [
		{
			key: "all_file_access",
			text: strings["allFileAccess"],
			info: strings["info-all_file_access"],
			category: categories.permissions,
			chevron: true,
		},
		{
			key: "fontSize",
			text: strings["font size"],
			value: terminalValues.fontSize,
			prompt: strings["font size"],
			promptType: "number",
			promptOptions: {
				test(value) {
					value = Number.parseInt(value);
					return value >= 8 && value <= 32;
				},
			},
			info: strings["info-fontSize"],
			category: categories.display,
		},
		{
			key: "fontFamily",
			text: strings["terminal:font family"],
			value: terminalValues.fontFamily,
			get select() {
				return fonts.getNames();
			},
			info: strings["info-fontFamily"],
			category: categories.display,
		},
		{
			key: "fontWeight",
			text: strings["terminal:font weight"],
			value: terminalValues.fontWeight,
			valueText: (value) => {
				const tuple = [
					["normal", strings["terminal:normal"]],
					["bold", strings["terminal:bold"]],
				].find((item) => item[0] === value);

				return tuple ? tuple[1] : value;
			},
			select: [
				["normal", strings["terminal:normal"]],
				["bold", strings["terminal:bold"]],
				"100",
				"200",
				"300",
				"400",
				"500",
				"600",
				"700",
				"800",
				"900",
			],
			info: strings["info-fontWeight"],
			category: categories.display,
		},

		{
			key: "letterSpacing",
			text: strings["letter spacing"],
			value: terminalValues.letterSpacing,
			prompt: strings["letter spacing"],
			promptType: "number",
			info: strings["info-letterSpacing"],
			category: categories.display,
		},
		{
			key: "fontLigatures",
			text: strings["font ligatures"],
			checkbox: terminalValues.fontLigatures,
			info: strings["info-fontLigatures"],
			category: categories.display,
		},
		{
			key: "showScrollbar",
			text: strings["terminal:show scrollbar"] || "Show Scrollbar",
			checkbox: terminalValues.showScrollbar !== false,
			info:
				strings["info-terminal-show-scrollbar"] ||
				"Show the xterm scrollbar beside the terminal.",
			category: categories.display,
		},
		{
			key: "cursorStyle",
			text: strings["terminal:cursor style"],
			value: terminalValues.cursorStyle,
			valueText: (value) => {
				const option = [
					["block", strings["terminal:block"]],
					["underline", strings["terminal:underline"]],
					["bar", strings["terminal:bar"]],
				].find((item) => item[0] === value);
				return option ? option[1] : value;
			},
			select: [
				["block", strings["terminal:block"]],
				["underline", strings["terminal:underline"]],
				["bar", strings["terminal:bar"]],
			],
			info: strings["info-cursorStyle"],
			category: categories.cursor,
		},
		{
			key: "cursorInactiveStyle",
			text: strings["terminal:cursor inactive style"],
			value: terminalValues.cursorInactiveStyle,
			valueText: (value) => {
				const options = [
					["outline", strings["terminal:inactive outline"]],
					["block", strings["terminal:inactive block"]],
					["underline", strings["terminal:inactive underline"]],
					["bar", strings["terminal:inactive bar"]],
					["none", strings["terminal:inactive none"]],
				];
				const option = options.find((item) => item[0] === value);
				return option ? option[1] : value;
			},
			select: [
				["outline", strings["terminal:inactive outline"]],
				["block", strings["terminal:inactive block"]],
				["underline", strings["terminal:inactive underline"]],
				["bar", strings["terminal:inactive bar"]],
				["none", strings["terminal:inactive none"]],
			],
			info: strings["info-cursorInactiveStyle"],
			category: categories.cursor,
		},
		{
			key: "cursorBlink",
			text: strings["terminal:cursor blink"],
			checkbox: terminalValues.cursorBlink,
			info: strings["info-cursorBlink"],
			category: categories.cursor,
		},
		{
			key: "scrollback",
			text: strings["terminal:scrollback"],
			value: terminalValues.scrollback,
			prompt: strings["terminal:scrollback"],
			promptType: "number",
			promptOptions: {
				test(value) {
					value = Number.parseInt(value);
					return value >= 100 && value <= 10000;
				},
			},
			info: strings["info-scrollback"],
			category: categories.session,
		},
		{
			key: "tabStopWidth",
			text: strings["terminal:tab stop width"],
			value: terminalValues.tabStopWidth,
			prompt: strings["terminal:tab stop width"],
			promptType: "number",
			promptOptions: {
				test(value) {
					value = Number.parseInt(value);
					return value >= 1 && value <= 8;
				},
			},
			info: strings["info-tabStopWidth"],
			category: categories.session,
		},
		{
			key: "convertEol",
			text: strings["terminal:convert eol"],
			checkbox: terminalValues.convertEol,
			info: strings["settings-info-terminal-convert-eol"],
			category: categories.session,
		},
		{
			key: "imageSupport",
			text: strings["terminal:image support"],
			checkbox: terminalValues.imageSupport,
			info: strings["info-imageSupport"],
			category: categories.session,
		},
		{
			key: "confirmTabClose",
			text: strings["terminal:confirm tab close"],
			checkbox: terminalValues.confirmTabClose !== false,
			info: strings["info-confirmTabClose"],
			category: categories.session,
		},
		{
			key: "failsafeMode",
			text: strings["terminal:failsafe"],
			checkbox: terminalValues.failsafeMode,
			info: strings["terminal:failsafe-info"],
			category: categories.maintenance,
		},
		{
			key: "prootDebug",
			text: "PRoot Debug",
			checkbox: terminalValues.prootDebug,
			info: "Enable verbose PRoot logging (PROOT_VERBOSE=2). Useful for debugging sandbox issues.",
			category: categories.maintenance,
		},
		{
			key: "backup",
			text: strings.backup,
			info: strings["info-backup"],
			category: categories.maintenance,
			chevron: true,
		},
		{
			key: "restore",
			text: strings.restore,
			info: strings["info-restore"],
			category: categories.maintenance,
			chevron: true,
		},
		{
			key: "uninstall",
			text: strings.uninstall,
			info: strings["info-uninstall"],
			category: categories.maintenance,
			chevron: true,
		},
	];

	const supportedItems = items.filter(
		(item) =>
			platform.localExecution ||
			![
				"all_file_access",
				"failsafeMode",
				"prootDebug",
				"backup",
				"restore",
				"uninstall",
			].includes(item.key),
	);
	return settingsPage(title, supportedItems, callback, undefined, {
		preserveOrder: true,
		pageClassName: "detail-settings-page",
		listClassName: "detail-settings-list",
		infoAsDescription: true,
		valueInTail: true,
	});

	/**
	 * Callback for settings page when an item is clicked
	 * @param {string} key
	 * @param {string} value
	 */
	async function callback(key, value) {
		switch (key) {
			case "all_file_access":
				if (ANDROID_SDK_INT >= 30) {
					system.isManageExternalStorageDeclared((boolStr) => {
						if (boolStr === "true") {
							system.requestStorageManager(console.log, console.error);
						} else {
							alert(strings["feature not available"]);
						}
					}, alert);
				} else {
					alert(strings["feature not available"]);
				}

				return;
			case "backup":
				backupTerminal();
				return;

			case "restore":
				restoreTerminal();
				return;

			case "uninstall":
				uninstallTerminal();
				return;

			case "prootDebug":
				appSettings.update({
					terminalSettings: {
						...values.terminalSettings,
						[key]: value,
					},
				});
				Executor.setProotDebug(value);
				Executor.BackgroundExecutor.setProotDebug(value);
				break;

			default:
				appSettings.update({
					terminalSettings: {
						...values.terminalSettings,
						[key]: value,
					},
				});

				openTerminals.applySetting(key, value);
				break;
		}
	}
}
