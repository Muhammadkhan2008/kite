import "./style.scss";
import Page from "components/page";
import searchBar from "components/searchbar";
import openTerminals from "components/terminal/openTerminals";
import {
	DEFAULT_TERMINAL_SETTINGS,
	getTerminalSettings,
} from "components/terminal/terminalDefaults";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import dialog from "dialogs/dialog";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import Ref from "html-tag-js/ref";
import actionStack from "lib/actionStack";
import customFont from "lib/customFont";
import fonts from "lib/fonts";
import appSettings from "lib/settings";
import FileBrowser from "pages/fileBrowser";
import escapeHtml from "utils/escapeHtml";
import helpers from "utils/helpers";

export default function fontManager() {
	const defaultEditorFont = "Roboto Mono";
	const defaultTerminalFont = DEFAULT_TERMINAL_SETTINGS.fontFamily;
	const defaultAppFontLabel = strings.default || "Default";
	const targetLabels = {
		app: "App",
		editor: "Editor",
		terminal: "Terminal",
		all: "All",
	};
	const $page = Page(strings.fonts?.capitalize());
	const $search = <span attr-action="search" className="icon search"></span>;
	const $addFont = <span attr-action="add-font" className="icon add"></span>;
	const list = Ref();
	$page.classList.add("font-manager-page");

	actionStack.push({
		id: "fontManager",
		action: () => {
			$page.hide();
			$page.removeEventListener("click", clickHandler);
		},
	});

	$page.onhide = () => {
		actionStack.remove("fontManager");
	};

	$page.body = <div ref={list} className="main list font-manager-list"></div>;

	$page.querySelector("header").append($search, $addFont);

	app.append($page);
	renderFonts();
	helpers.showAd();

	$page.addEventListener("click", clickHandler);

	function renderFonts() {
		const fontNames = fonts.getNames();
		let $currentItem;
		const content = [];
		const defaultAppliedTargets = getAppliedTargets("");

		const $defaultItem = (
			<FontItem
				name={defaultAppFontLabel}
				appliedTargets={defaultAppliedTargets}
				subtitle="System default app font"
				deletable={false}
				onSelect={() => chooseApplyTarget("")}
			/>
		);
		if (defaultAppliedTargets.length) $currentItem = $defaultItem;
		content.push($defaultItem);

		fontNames.forEach((fontName) => {
			const appliedTargets = getAppliedTargets(fontName);
			const $item = (
				<FontItem
					name={fontName}
					appliedTargets={appliedTargets}
					deletable={fonts.isCustom(fontName)}
					onSelect={() => chooseApplyTarget(fontName)}
					onDelete={() => deleteFont(fontName)}
				/>
			);
			if (!$currentItem && appliedTargets.length) $currentItem = $item;
			content.push($item);
		});

		list.el.content = content;
		$currentItem?.scrollIntoView();
	}

	async function clickHandler(e) {
		const $target = e.target;
		if (!($target instanceof HTMLElement)) return;
		const action = $target.getAttribute("action") || $target.dataset.action;
		if (!action) return;

		switch (action) {
			case "search":
				searchBar(list.el);
				break;
			case "add-font":
				await addNewFont();
				break;
		}
	}

	async function addNewFont() {
		try {
			const { url, name } = await FileBrowser(
				"file",
				"Select font file (.ttf, .otf, .woff)",
				false,
			);

			// Check if file is a font file
			const ext = name.toLowerCase().split(".").pop();
			if (!["ttf", "otf", "woff", "woff2"].includes(ext)) {
				toast("Please select a valid font file (.ttf, .otf, .woff)");
				return;
			}

			const fontName = await prompt(
				"Font Name",
				customFont.suggestName(name),
				"text",
				{ match: customFont.NAME },
			);
			if (!fontName) return;

			// Check if font already exists
			if (fonts.get(fontName)) {
				toast("Font with this name already exists");
				return;
			}

			await addFontFromFile(fontName, url);
		} catch (error) {
			if (error.message !== "User cancelled") {
				toast("Failed to add font: " + error.message);
			}
		}
	}

	async function addFontFromFile(fontName, fontUrl) {
		let css;
		loader.showTitleLoader();
		try {
			css = await customFont.css(fontName, await customFont.save(fontUrl));
		} finally {
			loader.removeTitleLoader();
		}
		const editedCSS = await showCSSEditor(css, fontName);
		if (editedCSS === null) return customFont.removeFile(css);
		fonts.addCustom(fontName, editedCSS);
		renderFonts();
		toast(`Font "${fontName}" added successfully`);
	}

	async function showCSSEditor(css, fontName) {
		return new Promise((resolve) => {
			const htmlContent = `
				<div style="margin-bottom: 10px; font-size: 0.9em; opacity: 0.8;">
					Edit the CSS @font-face rule below:
				</div>
				<textarea 
					class="input font-css-editor" 
					placeholder="Enter CSS @font-face rule..."
					rows="8"
					style="font-family: monospace; font-size: 0.85em; line-height: 1.4; resize: vertical;"
				>${escapeHtml(css)}</textarea>
			`;

			const editDialog = dialog(
				`Edit CSS - ${fontName}`,
				htmlContent,
				"Save",
				"Cancel",
			)
				.then((children) => {
					const textarea = children[0].querySelector(".font-css-editor");
					if (textarea) {
						textarea.focus();
						textarea.select();
					}
				})
				.ok(() => {
					const textarea = document.querySelector(".font-css-editor");
					const value = textarea ? textarea.value : css;
					resolve(value);
					editDialog.hide();
				})
				.cancel(() => {
					resolve(null);
					editDialog.hide();
				})
				.onhide(() => resolve(null));
		});
	}

	function getAppliedTargets(fontName) {
		const appFont = appSettings.value.appFont || "";
		const editorFont = appSettings.value.editorFont || defaultEditorFont;
		const terminalFont = getTerminalSettings().fontFamily;
		const appliedTargets = [];

		if (fontName) {
			if (appFont === fontName) appliedTargets.push("app");
			if (editorFont === fontName) appliedTargets.push("editor");
			if (terminalFont === fontName) appliedTargets.push("terminal");
			return appliedTargets;
		}

		if (!appFont) appliedTargets.push("app");
		return appliedTargets;
	}

	function getTargetOptionText(fontName, target) {
		if (fontName) {
			return `Apply to ${targetLabels[target]}`;
		}

		switch (target) {
			case "app":
				return "Reset App font";
			case "editor":
				return "Reset Editor font";
			case "terminal":
				return "Reset Terminal font";
			case "all":
				return "Reset all fonts";
			default:
				return "Reset font";
		}
	}

	async function chooseApplyTarget(fontName) {
		const title = fontName
			? `Apply "${fontName}"`
			: `${defaultAppFontLabel} font`;

		const target = await select(
			title,
			[
				["app", getTargetOptionText(fontName, "app")],
				["editor", getTargetOptionText(fontName, "editor")],
				["terminal", getTargetOptionText(fontName, "terminal")],
				["all", getTargetOptionText(fontName, "all")],
			],
			true,
		).catch(() => null);

		if (!target) return;

		await applyFontToTarget(fontName, target);
	}

	async function applyFontToTarget(fontName, target) {
		try {
			await applyFont(
				fontName,
				target === "all" ? ["app", "editor", "terminal"] : [target],
			);
			toast(getApplyToast(fontName, target));
			renderFonts();
		} catch (error) {
			toast("Failed to apply font: " + error.message);
		}
	}

	/**
	 * @param {string} fontName empty for the default font of each target
	 * @param {("app"|"editor"|"terminal")[]} targets
	 */
	async function applyFont(fontName, targets) {
		const changed = {};
		if (targets.includes("app")) {
			await fonts.setAppFont(fontName);
			changed.appFont = fontName;
		}
		if (targets.includes("editor")) {
			changed.editorFont = fontName || defaultEditorFont;
			await fonts.setEditorFont(changed.editorFont);
		}
		if (targets.includes("terminal")) {
			const fontFamily = fontName || defaultTerminalFont;
			changed.terminalSettings = {
				...appSettings.value.terminalSettings,
				fontFamily,
			};
			await openTerminals.applySetting("fontFamily", fontFamily);
		}
		await appSettings.update(changed, false);
	}

	function getApplyToast(fontName, target) {
		const label = fontName ? `"${fontName}"` : "default font";
		switch (target) {
			case "app":
				return `${label} applied to app`;
			case "editor":
				return `${label} applied to editor`;
			case "terminal":
				return `${label} applied to terminal`;
			case "all":
				return `${label} applied to app, editor, and terminal`;
			default:
				return "Font applied";
		}
	}

	async function deleteFont(fontName) {
		// Don't allow deleting default fonts
		if (!fonts.isCustom(fontName)) {
			toast("Cannot delete default fonts");
			return;
		}

		const shouldDelete = await confirm(
			"Delete Font",
			`Are you sure you want to delete "${fontName}"?`,
		);

		if (!shouldDelete) return;

		const css = fonts.get(fontName);
		const targets = getAppliedTargets(fontName);
		fonts.remove(fontName);
		try {
			if (targets.length) await applyFont("", targets);
			await customFont.removeFile(css);
			const restored = targets.length
				? `, restored ${targets.join(", ")} font defaults`
				: "";
			toast(`Font "${fontName}" deleted${restored}`);
		} catch (error) {
			toast(`Font "${fontName}" removed, but: ${helpers.errorMessage(error)}`);
		}
		renderFonts();
	}

	function FontItem({
		name,
		appliedTargets,
		subtitle,
		deletable = true,
		onSelect,
		onDelete,
	}) {
		const isBuiltIn = name !== defaultAppFontLabel && !fonts.isCustom(name);
		const isApplied = appliedTargets.length > 0;
		const resolvedSubtitle =
			subtitle ||
			(isApplied
				? "Applied font"
				: isBuiltIn
					? "Built-in font"
					: "Custom font");

		const $item = (
			<div
				tabIndex={1}
				className={`list-item has-subtitle ${isApplied ? "current-font" : ""}`}
				data-key={name}
				data-action="select-font"
			>
				<span className="icon text_format"></span>
				<div className="container">
					<div className="text">{name}</div>
					<small className="value">{resolvedSubtitle}</small>
				</div>
				{appliedTargets.length || deletable ? (
					<div className="setting-tail">
						{appliedTargets.map((target) => (
							<span
								key={`${name}-${target}`}
								className={`font-manager-badge font-manager-badge-${target}`}
							>
								{targetLabels[target]}
							</span>
						))}
						{deletable ? (
							<span
								className="icon delete font-manager-action"
								data-action="delete"
								title="Delete font"
							></span>
						) : null}
					</div>
				) : null}
			</div>
		);

		$item.onclick = (e) => {
			const $target = e.target;
			const action = $target.dataset.action;
			if (action === "delete" && deletable) {
				e.stopPropagation();
				onDelete();
			} else if (
				!$target.classList.contains("font-manager-action") ||
				action === "select-font"
			) {
				onSelect();
			}
		};

		return $item;
	}
}
