// Package Updates: shows newer versions of the packages in package.json or
// requirements.txt and writes them into the file.
import toast from "components/toast";
import openPage from "../shared/openPage";
import { findUpdates, LISTS } from "../shared/packageList";

const ID = "kite.tools.updates";
const style = document.createElement("style");
style.textContent = `.kite-updates{height:100%;overflow:auto;padding:14px;box-sizing:border-box}
.kite-updates .status{margin:0 2px 12px;font-size:13px;color:var(--secondary-text-color)}
.kite-updates .item{display:flex;align-items:center;gap:10px;padding:10px 12px;margin-bottom:8px;border-radius:12px;border:1px solid var(--border-color);background:var(--secondary-color)}
.kite-updates .about{flex:1;min-width:0}
.kite-updates .name{font:600 14px var(--editor-font-family,monospace);overflow-wrap:anywhere;color:var(--primary-text-color)}
.kite-updates .versions{font-size:12px;color:var(--secondary-text-color);margin-top:3px}
.kite-updates .major{color:#f2b84b}.kite-updates .bad{color:#ff6b6b}
.kite-updates button{border:none;border-radius:10px;min-height:40px;padding:0 14px;background:var(--active-color);color:var(--button-text-color,#fff);font-weight:700}
.kite-updates button:disabled{opacity:.5}
.kite-updates .all{width:100%;margin-bottom:12px}
.kite-updates [hidden]{display:none!important}`;

if (window.acode) {
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode.addCommand({
			name: "kite-package-updates",
			description: "Package updates: package.json, requirements.txt",
			requiresView: false,
			exec: open,
		});
	});
	acode.setPluginUnmount(ID, () => {
		acode.removeCommand("kite-package-updates");
		style.remove();
	});
}

async function open() {
	const file = await chooseFile();
	if (!file) return;
	const { read, ask, install } = LISTS[file.filename];
	let entries;
	try {
		entries = read(textOf(file));
	} catch (error) {
		return toast(`${file.filename}: ${error.message}`);
	}
	if (!entries.length) return toast("No packages with a version in this file");
	show(file, entries, ask, install);
}

function show(file, entries, ask, install) {
	const root = element("div", "kite-updates");
	const $status = element("p", "status", `Asking about ${entries.length}…`);
	const $all = element("button", "all");
	const $list = element("div", "list");
	const updates = [];
	let asked = 0;
	$all.type = "button";
	$all.hidden = true;
	$all.onclick = () => update(updates.filter(isSafe));
	root.append($status, $all, $list);
	openPage(ID, `Updates · ${file.filename}`, root);
	findUpdates(entries, ask, onResult);

	function onResult(entry, result) {
		asked++;
		if (result.step || result.warning || result.error) {
			const item = { ...entry, ...result, done: false };
			updates.push(item);
			updates.sort((a, b) => a.from - b.from);
			item.$row = row(item, () => update([item]));
			const next = updates[updates.indexOf(item) + 1];
			$list.insertBefore(item.$row, next?.$row || null);
		}
		refresh();
	}

	function update(items) {
		const changed = write(file, items);
		for (const { name } of changed) {
			for (const item of updates.filter((it) => it.name === name)) {
				item.done = true;
				item.$row.querySelector("button").textContent = "Updated";
				item.$row.querySelector("button").disabled = true;
			}
		}
		if (changed.length) toast(`Save the file, then run: ${install}`);
		refresh();
	}

	function refresh() {
		const newer = updates.filter((item) => item.step && !item.done);
		const safe = newer.filter(isSafe).length;
		$status.textContent =
			asked < entries.length
				? `Asked about ${asked} of ${entries.length}…`
				: `${newer.length} of ${entries.length} packages can be updated`;
		$all.hidden = asked < entries.length || safe < 2;
		$all.textContent = `Update ${safe} without breaking changes`;
	}
}

/** The open list, or one from the top of the project's folders. */
async function chooseFile() {
	const { activeFile } = editorManager;
	if (LISTS[activeFile?.filename]) return activeFile;
	const found = [];
	for (const { url, title } of acode.require("addedfolder") || []) {
		const entries = await acode
			.require("fs")(url)
			.lsDir()
			.catch(() => []);
		for (const { name, url: file } of entries) {
			if (LISTS[name]) found.push([file, `${title}/${name}`]);
		}
	}
	if (!found.length) {
		toast("Open a package.json or requirements.txt first");
		return null;
	}
	const url =
		found.length === 1 ? found[0][0] : await acode.select("Which list?", found);
	if (!url) return null;
	await acode.require("openFile")(url, { render: true });
	return editorManager.activeFile;
}

function textOf(file) {
	return file.session.doc.toString();
}

/**
 * Writes new versions into the file as it is now: it may have changed since.
 * @returns {Array} the packages whose version was written
 */
function write(file, items) {
	file.makeActive();
	const view = editorManager.editor;
	if (view.state.readOnly) {
		toast("This file is read-only");
		return [];
	}
	const changes = LISTS[file.filename]
		.read(view.state.doc.toString())
		.flatMap(({ name, version, from }) => {
			const item = items.find(
				(it) => it.step && it.name === name && it.version === version,
			);
			if (!item) return [];
			return [{ from, to: from + version.length, insert: item.newest, item }];
		});
	view.dispatch({ changes });
	return changes.map(({ item }) => item);
}

function row(item, onUpdate) {
	const $row = element("div", "item");
	const $about = element("div", "about");
	const { name, version, newest, step, warning, error } = item;
	$about.append(element("div", "name", name));
	if (step) {
		const text = `${version} → ${newest}`;
		const major = step === "major";
		$about.append(
			element(
				"div",
				`versions ${step}`,
				major ? `${text} · may need changes in your code` : text,
			),
		);
	}
	if (warning || error) {
		$about.append(element("div", "versions bad", warning || error));
	}
	$row.append($about);
	if (step) {
		const $button = element("button", "", "Update");
		$button.type = "button";
		$button.onclick = onUpdate;
		$row.append($button);
	}
	return $row;
}

function isSafe({ step, done }) {
	return step === "minor" && !done;
}

function element(name, className, text = "") {
	const $element = document.createElement(name);
	$element.className = className;
	$element.textContent = text;
	return $element;
}
