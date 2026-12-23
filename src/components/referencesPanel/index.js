import "./styles.scss";
import bottomSheet from "components/bottomSheet";
import { openReferencesTab } from "./referencesTab";
import {
	buildFlatList,
	clearHighlightCache,
	createReferenceItem,
	getReferencesStats,
	navigateToReference,
} from "./utils";

let currentPanel = null;

function createReferencesPanel() {
	const state = {
		/** Counts the searches: a slow answer must not land under a newer title. */
		turn: 0,
		loading: true,
		symbolName: "",
		references: [],
		collapsedFiles: new Set(),
		flatItems: [],
	};

	const $mask = <span className="references-panel-mask" />;
	const $panel = <div className="references-panel" />;
	const $dragHandle = <div className="drag-handle" />;
	const sheet = bottomSheet("references-panel", {
		$mask,
		$panel,
		$handle: $dragHandle,
		onHide,
	});
	const { hide } = sheet;
	const $title = <div className="header-title" />;
	const $subtitle = <span className="header-subtitle" />;
	const $content = <div className="panel-content" />;
	const $refList = <div className="references-list" />;

	const $openTabBtn = (
		<button
			className="action-btn open-tab-btn"
			title="Open in Tab"
			onclick={openInTab}
		>
			<span className="icon fullscreen" />
		</button>
	);

	const $closeBtn = (
		<button className="action-btn close-btn" onclick={hide}>
			<span className="icon clearclose" />
		</button>
	);

	const $header = (
		<div className="panel-header">
			<div className="header-content">
				{$title}
				{$subtitle}
			</div>
			<div className="header-actions">
				{$openTabBtn}
				{$closeBtn}
			</div>
		</div>
	);

	$panel.append($dragHandle, $header, $content);
	function setTitle(symbolName) {
		$title.innerHTML = "";
		$title.append(
			<span className="icon linkinsert_link" />,
			<span>References to </span>,
			<span className="symbol-name">{symbolName}</span>,
		);
	}

	function setSubtitle(text) {
		$subtitle.textContent = text;
	}

	function openInTab() {
		const refs = state.references;
		const sym = state.symbolName;
		hide();
		openReferencesTab({
			symbolName: sym,
			references: refs,
		});
	}

	function toggleFile(uri) {
		if (state.collapsedFiles.has(uri)) {
			state.collapsedFiles.delete(uri);
		} else {
			state.collapsedFiles.add(uri);
		}
		renderReferencesList();
	}

	function renderLoading() {
		$content.innerHTML = "";
		$content.append(
			<div className="loading-state">
				<div className="loader" />
				<span>Finding references...</span>
			</div>,
		);
	}

	function renderEmpty() {
		$content.innerHTML = "";
		$content.append(
			<div className="empty-state">
				<span className="icon search" />
				<span>No references found</span>
			</div>,
		);
	}

	function renderReferencesList() {
		$refList.innerHTML = "";

		const visibleItems = state.flatItems.filter((item) => {
			if (item.type === "file-header") return true;
			return !state.collapsedFiles.has(item.uri);
		});

		const fragment = document.createDocumentFragment();

		for (const item of visibleItems) {
			const $el = createReferenceItem(item, {
				collapsedFiles: state.collapsedFiles,
				onToggleFile: toggleFile,
				onNavigate: (ref) => {
					hide();
					navigateToReference(ref);
				},
			});
			fragment.appendChild($el);
		}

		$refList.appendChild(fragment);
		$content.innerHTML = "";
		$content.appendChild($refList);
	}

	async function renderReferences() {
		$content.innerHTML = "";
		$content.append(
			<div className="loading-state">
				<div className="loader" />
				<span>Highlighting code...</span>
			</div>,
		);

		const stats = getReferencesStats(state.references);
		setSubtitle(stats.text);

		const { turn } = state;
		const items = await buildFlatList(state.references, state.symbolName);
		if (turn !== state.turn) return;
		state.flatItems = items;

		renderReferencesList();
	}

	function show(options = {}) {
		if (currentPanel && currentPanel !== panelInstance) {
			currentPanel.hide();
		}
		currentPanel = panelInstance;

		state.turn++;
		state.symbolName = options.symbolName || "";
		state.references = [];
		state.loading = true;
		state.collapsedFiles.clear();
		state.flatItems = [];

		clearHighlightCache();

		setTitle(state.symbolName);
		setSubtitle("Searching...");
		renderLoading();

		sheet.show();
	}

	function onHide() {
		if (currentPanel === panelInstance) currentPanel = null;
	}

	function setReferences(references) {
		state.loading = false;
		state.references = references || [];

		if (state.references.length === 0) {
			setSubtitle("No references found");
			renderEmpty();
		} else {
			renderReferences();
		}
	}

	function setError(message) {
		state.loading = false;
		setSubtitle("Error");
		$content.innerHTML = "";
		$content.append(
			<div className="empty-state">
				<span className="icon error_outline" />
				<span>{message}</span>
			</div>,
		);
	}

	const panelInstance = {
		show,
		hide,
		setReferences,
		setError,
		get turn() {
			return state.turn;
		},
		get visible() {
			return sheet.visible;
		},
	};

	return panelInstance;
}

let panelSingleton = null;

function getPanel() {
	if (!panelSingleton) {
		panelSingleton = createReferencesPanel();
	}
	return panelSingleton;
}

export function showReferencesPanel(options) {
	const panel = getPanel();
	panel.show(options);
	const { turn } = panel;
	return {
		setReferences(references) {
			if (turn === panel.turn) panel.setReferences(references);
		},
		setError(message) {
			if (turn === panel.turn) panel.setError(message);
		},
	};
}

export function hideReferencesPanel() {
	const panel = getPanel();
	panel.hide();
}

export { openReferencesTab };

export default {
	show: showReferencesPanel,
	hide: hideReferencesPanel,
	getPanel,
	openReferencesTab,
};
