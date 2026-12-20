// TODO Finder: a sidebar that lists TODO, FIXME, HACK, NOTE and BUG comments
// in the open project and open files. Tap one to jump to it.
(() => {
	const ID = "kite.tools.todos";
	const APP = "kite-todos";
	const TAGS = /\b(TODO|FIXME|HACK|BUG|NOTE|XXX)\b[:\s]*(.*)/;
	const SKIP = /^(node_modules|\.git|dist|build|\.next|vendor|target|__pycache__|\.venv|venv)$/;
	const TEXT = /\.(m?[jt]sx?|cjs|json|html?|css|s[ac]ss|less|vue|svelte|py|rb|php|go|rs|java|kt|kts|swift|c|cc|cpp|h|hpp|cs|dart|lua|sh|bash|zsh|ya?ml|toml|ini|md|txt|sql|r|pl|ex|exs|erl|hs|scala|clj|xml|gradle)$/i;
	const COLORS = { TODO: "#4fa3ff", FIXME: "#ff6b6b", BUG: "#ff6b6b", HACK: "#f2b84b", NOTE: "#5fcfa8", XXX: "#c39bff" };
	const MAX_FILES = 600;
	const MAX_SIZE = 400 * 1024;
	let $list = null;
	let scanning = false;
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

	function scanText(text) {
		const found = [];
		text.split("\n").forEach((line, index) => {
			const match = TAGS.exec(line);
			if (match && /(\/\/|#|\/\*|\*|<!--|--|;)/.test(line.slice(0, match.index))) {
				found.push({ tag: match[1], text: match[2].replace(/\*\/|-->/g, "").trim() || match[1], line: index + 1 });
			}
		});
		return found;
	}

	async function walk(fs, url, files, depth = 0) {
		if (files.length >= MAX_FILES || depth > 8) return;
		let entries = [];
		try {
			entries = await fs(url).lsDir();
		} catch {
			return;
		}
		for (const entry of entries) {
			if (files.length >= MAX_FILES) return;
			if (entry.isDirectory) {
				if (!SKIP.test(entry.name)) await walk(fs, entry.url, files, depth + 1);
			} else if (TEXT.test(entry.name) && (!entry.length || entry.length < MAX_SIZE)) {
				files.push(entry);
			}
		}
	}

	async function scan() {
		if (scanning || !$list) return;
		scanning = true;
		$list.innerHTML = '<p class="empty">Scanning…</p>';
		const fs = acode.require("fs");
		const results = new Map();
		for (const file of editorManager.files || []) {
			const session = file.session;
			const text = session?.getValue?.() ?? session?.doc?.toString?.();
			if (text) results.set(file.uri || file.id, { name: file.filename, uri: file.uri, file, items: scanText(text) });
		}
		const files = [];
		for (const folder of acode.require("addedfolder") || []) await walk(fs, folder.url, files);
		for (const file of files) {
			if (results.has(file.url)) continue;
			try {
				const text = await fs(file.url).readFile("utf8");
				results.set(file.url, { name: file.name, uri: file.url, items: scanText(text) });
			} catch {}
		}
		render([...results.values()].filter((entry) => entry.items.length));
		scanning = false;
	}

	async function jump(entry, line) {
		if (entry.uri) {
			await acode.require("openFile")(entry.uri, { cursorPos: { row: line, column: 0 }, render: true });
		} else {
			entry.file?.makeActive?.();
		}
		setTimeout(() => {
			const view = editorManager.editor;
			if (!view || line > view.state.doc.lines) return;
			const at = view.state.doc.line(line).from;
			view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
			view.focus();
		}, 150);
	}

	function render(entries) {
		$list.innerHTML = "";
		if (!entries.length) {
			$list.innerHTML = '<p class="empty">No TODO, FIXME or NOTE comments found. Open a folder or a file to scan it.</p>';
			return;
		}
		for (const entry of entries) {
			const title = document.createElement("div");
			title.className = "file";
			title.textContent = `${entry.name} · ${entry.items.length}`;
			$list.append(title);
			for (const item of entry.items) {
				const row = document.createElement("button");
				row.type = "button";
				row.className = "item";
				row.innerHTML = '<span class="tag"></span><span class="text"></span><span class="line"></span>';
				row.querySelector(".tag").textContent = item.tag;
				row.querySelector(".tag").style.background = COLORS[item.tag] || "#999";
				row.querySelector(".text").textContent = item.text;
				row.querySelector(".line").textContent = `:${item.line}`;
				row.onclick = () => jump(entry, item.line);
				$list.append(row);
			}
		}
	}

	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode.require("sidebarApps").add(
			"check_circle_outline",
			APP,
			"TODOs",
			(container) => {
				container.classList.add("kite-todos");
				container.innerHTML = '<header><span>TODOs</span><button type="button" class="icon refresh" title="Scan again"></button></header><div class="list"></div>';
				$list = container.querySelector(".list");
				container.querySelector("button").onclick = scan;
				scan();
			},
			false,
			() => scan(),
		);
		acode.addCommand({
			name: "kite-show-todos",
			description: "Show TODOs in the project",
			requiresView: false,
			exec() {
				acode.require("sidebarApps").open?.(APP);
				scan();
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => {
		acode.require("sidebarApps").remove(APP);
		acode.removeCommand("kite-show-todos");
		style.remove();
		$list = null;
	});
})();
