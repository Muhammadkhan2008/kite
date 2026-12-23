// TODO Finder: a sidebar that lists TODO, FIXME, HACK, NOTE and BUG comments
// in the open project and open files. Tap one to jump to it.
import { gotoLine } from "builtins/editorUtils";

const ID = "kite.tools.todos";
const APP = "kite-todos";
const TAGS = /\b(TODO|FIXME|HACK|BUG|NOTE|XXX)\b[:\s]*(.*)/;
const COMMENT = /(\/\/|#|\/\*|\*|<!--|--|;)/;
const SKIP =
	/^(node_modules|\.git|dist|build|\.next|vendor|target|__pycache__|\.venv|venv)$/;
const TEXT =
	/\.(m?[jt]sx?|cjs|json|html?|css|s[ac]ss|less|vue|svelte|py|rb|php|go|rs|java|kt|kts|swift|c|cc|cpp|h|hpp|cs|dart|lua|sh|bash|zsh|ya?ml|toml|ini|md|txt|sql|r|pl|ex|exs|erl|hs|scala|clj|xml|gradle)$/i;
const COLORS = {
	TODO: "#4fa3ff",
	FIXME: "#ff6b6b",
	BUG: "#ff6b6b",
	HACK: "#f2b84b",
	NOTE: "#5fcfa8",
	XXX: "#c39bff",
};
const MAX_FILES = 600;
const MAX_SIZE = 400 * 1024;
const MAX_DEPTH = 8;
const style = document.createElement("style");
style.textContent = `.kite-todos{display:flex;flex-direction:column;height:100%}
.kite-todos header{display:flex;align-items:center;gap:8px;padding:12px 14px 8px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--secondary-text-color)}
.kite-todos header span{flex:1}
.kite-todos header button{border:none;background:none;color:var(--secondary-text-color);font-size:18px;width:32px;height:32px}
.kite-todos .list{flex:1;overflow:auto;padding:0 8px 16px}
.kite-todos .file{margin:10px 6px 4px;font-size:12px;color:var(--secondary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kite-todos .item{display:flex;gap:8px;align-items:baseline;width:100%;padding:7px 8px;border:none;border-radius:8px;background:none;color:var(--primary-text-color);text-align:left;font-size:13px}
.kite-todos .item:active{background:var(--active-icon-color,rgba(127,127,127,.15))}
.kite-todos .tag{flex:none;font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;color:#111}
.kite-todos .text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kite-todos .line{flex:none;font-size:11px;color:var(--secondary-text-color)}
.kite-todos .empty{padding:16px;color:var(--secondary-text-color);font-size:13px;line-height:1.5}`;
let $list = null;
let scanning = false;

if (window.acode) {
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode
			.require("sidebarApps")
			.add("check_circle_outline", APP, "TODOs", show, false, scan);
		acode.addCommand({
			name: "kite-show-todos",
			description: "Show TODOs in the project",
			requiresView: false,
			exec() {
				acode.require("sidebarApps").open?.(APP);
				scan();
			},
		});
	});
	acode.setPluginUnmount(ID, () => {
		acode.require("sidebarApps").remove(APP);
		acode.removeCommand("kite-show-todos");
		style.remove();
		$list = null;
	});
}

function show(container) {
	container.classList.add("kite-todos");
	container.innerHTML =
		'<header><span>TODOs</span><button type="button" class="icon refresh" title="Scan again"></button></header><div class="list"></div>';
	$list = container.querySelector(".list");
	container.querySelector("button").onclick = scan;
	return scan();
}

async function scan() {
	if (scanning || !$list) return;
	scanning = true;
	say("Scanning…");
	try {
		await render();
	} catch (error) {
		console.error(error);
		say(`Could not read the project: ${error.message}`);
	} finally {
		scanning = false;
	}
}

async function render() {
	const found = new Map();
	for (const file of editorManager.files) {
		const text = file.type === "editor" && file.session?.doc?.toString();
		if (text)
			found.set(file.uri || file.id, { file, name: file.filename, text });
	}
	const files = [];
	for (const { url } of acode.require("addedfolder") || []) {
		await walk(url, "", files);
	}
	for (const { url, name } of files) {
		const text = found.get(url)?.text ?? (await read(url));
		found.set(url, { ...found.get(url), url, name, text });
	}
	if (!$list) return;
	$list.textContent = "";
	for (const entry of found.values()) {
		const items = scanText(entry.text);
		if (!items.length) continue;
		const $file = element("div", "file", `${entry.name} · ${items.length}`);
		$list.append($file, ...items.map((item) => row(entry, item)));
	}
	if (files.length >= MAX_FILES) {
		const note = `Only the first ${MAX_FILES} files were read.`;
		$list.append(element("p", "empty", note));
	} else if (!$list.childElementCount) {
		say(
			"No TODO, FIXME or NOTE comments found. Open a folder or a file to scan it.",
		);
	}
}

/** Collects the project's text files with their path in the project. */
async function walk(folder, path, files, depth = 0) {
	if (depth > MAX_DEPTH) return;
	const entries = await acode.require("fs")(folder).lsDir().catch(nothing);
	for (const { name, url, isDirectory, length } of entries) {
		if (files.length >= MAX_FILES) return;
		if (isDirectory) {
			if (SKIP.test(name)) continue;
			await walk(url, `${path}${name}/`, files, depth + 1);
		} else if (TEXT.test(name) && (length || 0) < MAX_SIZE) {
			files.push({ url, name: path + name });
		}
	}
}

async function read(url) {
	return acode
		.require("fs")(url)
		.readFile("utf8")
		.catch(() => "");
}

function scanText(text) {
	return text.split(/\r?\n/).flatMap((line, index) => {
		const match = TAGS.exec(line);
		if (!match || !COMMENT.test(line.slice(0, match.index))) return [];
		const [, tag, rest] = match;
		const said = rest.replace(/\*\/|-->/g, "").trim();
		return [{ tag, text: said || tag, line: index + 1 }];
	});
}

function row(entry, { tag, text, line }) {
	const $row = element("button", "item");
	const $tag = element("span", "tag", tag);
	$tag.style.background = COLORS[tag];
	$row.type = "button";
	$row.append($tag, element("span", "text", text));
	$row.append(element("span", "line", `:${line}`));
	$row.onclick = () => jump(entry, line);
	return $row;
}

async function jump({ url, file }, line) {
	if (file) file.makeActive();
	else await acode.require("openFile")(url, { render: true });
	gotoLine(editorManager.editor, line);
}

function say(text) {
	$list?.replaceChildren(element("p", "empty", text));
}

function element(name, className, text = "") {
	const $element = document.createElement(name);
	$element.className = className;
	$element.textContent = text;
	return $element;
}

function nothing() {
	return [];
}
