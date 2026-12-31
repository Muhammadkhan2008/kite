import "./style.scss";
import fsOperation from "fileSystem";
import builtins from "builtins";
import Sidebar from "components/sidebar";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import extensionStore from "lib/extensionStore";
import InstallState from "lib/installState";
import loadPlugin from "lib/loadPlugin";
import settings from "lib/settings";
import trustExtension from "lib/trustExtension";
import FileBrowser from "pages/fileBrowser";
import pluginPage from "pages/plugin";
import helpers from "utils/helpers";
import Url from "utils/Url";
import { isVersionGreater } from "utils/version";
import cliItems from "./cliItems";

/** @type {HTMLElement} */
let container;
/** @type {HTMLInputElement} */
let $search;
/** @type {HTMLElement} */
let $body;
/** @type {import("lib/extensionStore").StoreExtension[]} */
let store = extensionStore.cached();
let installed = [];
let storeState = "idle";

export default [
	"extension",
	"extensions",
	strings.plugins,
	initApp,
	false,
	refresh,
];

/**
 * Opens the panel with a search already typed.
 * @param {string} query
 */
export async function openWithSearch(query) {
	Sidebar.show();
	document
		.querySelector('[data-action="sidebar-app"][data-id="extensions"]')
		?.click();
	if (!$search) return;
	$search.value = query;
	render();
}

function initApp(el) {
	container = el;
	container.classList.add("extensions");
	$search = (
		<input
			type="search"
			name="search-ext"
			placeholder="Search extensions"
			oninput={render}
		/>
	);
	$body = <div className="ext-body scroll"></div>;
	container.content = [
		<div className="ext-header">
			<div className="ext-title">
				<span>Extensions</span>
				<button
					type="button"
					className="icon-button"
					title="Install from GitHub or a file"
					onclick={addSource}
				>
					<span className="icon add" />
				</button>
			</div>
			{$search}
		</div>,
		$body,
	];
	builtins.onChange(render);
	refresh();
}

async function refresh() {
	if (!container) return;
	installed = await listInstalled();
	render();
	if (storeState === "loading") return;
	storeState = "loading";
	render();
	store = await extensionStore.list();
	storeState = "ready";
	render();
}

function render() {
	if (!$body) return;
	const query = $search.value.trim().toLowerCase();
	const matches = (...fields) =>
		!query || fields.join(" ").toLowerCase().includes(query);

	const installedIds = new Set(installed.map((item) => item.id));
	const builtIn = builtins
		.list()
		.filter((item) => matches(item.name, item.description, item.category));
	const available = store.filter(
		(item) =>
			!installedIds.has(item.id) &&
			matches(item.name, item.description, item.author, item.category),
	);
	const mine = installed.filter((item) => matches(item.name, item.id));

	$body.content = [
		section("AI coding agents", cliItems(matches)),
		section(
			"Installed",
			mine.map(InstalledItem),
			query ? "" : "Extensions you add from the store or GitHub show here.",
		),
		section(
			storeState === "loading" ? "Store · updating…" : "Store",
			available.map(StoreItem),
			query ? "" : "Everything in the store is installed.",
		),
		section(
			`Built-in · ${builtins.activeCount}/${builtins.list().length} on`,
			builtIn.map(BuiltinItem),
		),
	].filter(Boolean);
	if (query && !$body.childElementCount) {
		$body.append(<p className="ext-empty">No extensions match “{query}”.</p>);
	}
}

function section(title, items, emptyText) {
	if (!items.length && !emptyText) return null;
	return (
		<section className="ext-section">
			<h3>{title}</h3>
			{items.length ? items : <p className="ext-empty">{emptyText}</p>}
		</section>
	);
}

function BuiltinItem(extension) {
	const enabled = builtins.isEnabled(extension.id);
	return (
		<div className={`ext-item${enabled ? "" : " off"}`}>
			<span
				className={`ext-icon ext-tile icon ${extension.icon}`}
				data-category={extension.category}
			/>
			<div className="ext-text">
				<strong>{extension.name}</strong>
				<span>{extension.description}</span>
			</div>
			<button
				type="button"
				className={`ext-switch${enabled ? " on" : ""}`}
				aria-pressed={String(enabled)}
				title={enabled ? "Turn off" : "Turn on"}
				onclick={() => builtins.setEnabled(extension.id, !enabled)}
			>
				<span />
			</button>
		</div>
	);
}

function StoreItem(extension) {
	const $button = (
		<button type="button" className="ext-action" onclick={install}>
			Install
		</button>
	);
	return (
		<div className="ext-item">
			{extension.icon ? (
				<img
					className="ext-icon"
					src={extensionStore.iconUrl(extension)}
					alt=""
				/>
			) : (
				<span className="ext-icon icon extension" />
			)}
			<div className="ext-text">
				<strong>{extension.name}</strong>
				<span>{extension.description}</span>
				<small>
					{[extension.author, `v${extension.version}`, extension.category]
						.filter(Boolean)
						.join(" · ")}
				</small>
			</div>
			{$button}
		</div>
	);

	async function install() {
		$button.disabled = true;
		$button.textContent = "…";
		try {
			await extensionStore.install(extension);
			toast(`${extension.name} installed`);
			await refresh();
		} catch (error) {
			console.error(error);
			toast(helpers.errorMessage(error));
			$button.disabled = false;
			$button.textContent = "Install";
		}
	}
}

function InstalledItem(plugin) {
	const enabled = settings.value.pluginsDisabled?.[plugin.id] !== true;
	const listed = store.find((item) => item.id === plugin.id);
	const update = listed && isVersionGreater(listed.version, plugin.version);
	return (
		<div
			className={`ext-item${enabled ? "" : " off"}`}
			onclick={(event) => {
				if (event.target.closest("button")) return;
				pluginPage({ id: plugin.id }, refresh, refresh);
			}}
		>
			{plugin.icon ? (
				<img className="ext-icon" src={plugin.icon} alt="" />
			) : (
				<span className="ext-icon icon extension" />
			)}
			<div className="ext-text">
				<strong>{plugin.name}</strong>
				<small>
					v{plugin.version}
					{enabled ? "" : " · off"}
				</small>
			</div>
			{update ? (
				<button
					type="button"
					className="ext-action"
					onclick={() => reinstall(listed)}
				>
					Update
				</button>
			) : null}
			<button
				type="button"
				className="icon more_vert ext-more"
				onclick={() => moreActions(plugin, enabled)}
			/>
		</div>
	);
}

async function addSource() {
	const source = await select("Install extension", [
		["github", "From GitHub or a link"],
		["file", "From a .zip on this device"],
	]);
	if (!source) return;
	let value;
	if (source === "github") {
		value = await prompt(
			"GitHub repository (owner/repo) or a link to a .zip",
			"",
			"text",
		);
	} else {
		value = await FileBrowser("file", "Select extension .zip").then(
			({ url }) => url,
			() => "",
		);
	}
	if (!value || !(await trustExtension(value))) return;
	await reinstall(value);
}

async function reinstall(source) {
	try {
		await extensionStore.install(source);
		toast(strings.success);
		await refresh();
	} catch (error) {
		console.error(error);
		toast(helpers.errorMessage(error));
	}
}

async function moreActions(plugin, enabled) {
	const pluginSettings = settings.uiSettings[`plugin-${plugin.id}`];
	const actions = [];
	if (pluginSettings) actions.push(["settings", strings.settings]);
	if (plugin.source) actions.push(["reinstall", "Reinstall"]);
	actions.push(["toggle", enabled ? "Turn off" : "Turn on"]);
	actions.push(["uninstall", strings.uninstall]);

	const action = await select(plugin.name, actions);
	if (action === "settings") {
		pluginSettings.setTitle(plugin.name);
		pluginSettings.show();
	} else if (action === "reinstall") {
		await reinstall(plugin.source);
	} else if (action === "toggle") {
		await setEnabled(plugin.id, !enabled);
	} else if (action === "uninstall") {
		const sure = await confirm(strings.uninstall, `Remove ${plugin.name}?`);
		if (sure) await uninstall(plugin.id);
	}
}

async function setEnabled(id, enabled) {
	const disabled = { ...(settings.value.pluginsDisabled || {}) };
	if (enabled) delete disabled[id];
	else disabled[id] = true;
	await settings.update({ pluginsDisabled: disabled }, false);
	if (enabled) await loadPlugin(id);
	else acode.unmountPlugin(id);
	await refresh();
}

async function uninstall(id) {
	try {
		const state = await InstallState.new(id);
		await Promise.all([
			fsOperation(Url.join(PLUGIN_DIR, id)).delete(),
			state.delete(state.storeUrl),
		]);
		document.getElementById(`${id}-mainScript`)?.remove();
		acode.unmountPlugin(id);
		await refresh();
	} catch (error) {
		helpers.error(error);
	}
}

async function listInstalled() {
	let entries = [];
	try {
		entries = await fsOperation(PLUGIN_DIR).lsDir();
	} catch {
		return [];
	}
	const plugins = await Promise.all(
		entries.map(async (item) => {
			const id = Url.basename(item.url);
			try {
				const plugin = await fsOperation(
					Url.join(item.url, "plugin.json"),
				).readFile("json");
				if (plugin.icon) {
					plugin.icon = await helpers
						.toInternalUri(Url.join(PLUGIN_DIR, id, plugin.icon))
						.catch(() => "");
				}
				plugin.id ??= id;
				return plugin;
			} catch (error) {
				console.warn(`Skipping unreadable extension "${id}"`, error);
				return null;
			}
		}),
	);
	return plugins.filter(Boolean);
}
