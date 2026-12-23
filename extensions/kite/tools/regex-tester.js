// Regex Tester: try a regular expression on sample text and see every match
// and capture group as you type.
import { activeView, insertAtCursor, selectedText } from "builtins/editorUtils";
import findMatches from "../shared/findMatches";
import openPage from "../shared/openPage";

const ID = "kite.tools.regex";
const PATTERN = "kite.regex.pattern";
const TEXT = "kite.regex.text";
const SAMPLE = "Write to hello@kite.dev or team@example.com";
const TYPING_MS = 150;
const style = document.createElement("style");
style.textContent = `.kite-regex{display:flex;flex-direction:column;gap:10px;height:100%;overflow:auto;padding:14px;box-sizing:border-box}
.kite-regex .row{display:flex;gap:8px}
.kite-regex input,.kite-regex textarea{background:var(--secondary-color);color:var(--primary-text-color);border:1px solid var(--border-color);border-radius:10px;padding:9px 10px;font:13px var(--editor-font-family,monospace);box-sizing:border-box}
.kite-regex .pattern{flex:1;min-width:0}.kite-regex .flags{width:64px}
.kite-regex textarea{width:100%;min-height:110px;resize:vertical}
.kite-regex .view{padding:10px;border-radius:10px;border:1px solid var(--border-color);font:13px/1.6 var(--editor-font-family,monospace);white-space:pre-wrap;word-break:break-word}
.kite-regex mark{background:var(--active-color);color:var(--button-text-color,#fff);border-radius:3px}
.kite-regex .status{font-size:12px;color:var(--secondary-text-color)}.kite-regex .err{color:#ff6b6b}
.kite-regex ol{margin:0;padding-left:22px;font:12px/1.6 var(--editor-font-family,monospace);color:var(--secondary-text-color)}
.kite-regex ol b{color:var(--primary-text-color)}
.kite-regex .actions button{border:1px solid var(--border-color);background:none;color:var(--primary-text-color);border-radius:16px;padding:6px 12px;font-size:12px}`;
const HTML = `<div class="row"><input class="pattern" placeholder="\\b(\\w+)@(\\w+)\\.com" spellcheck="false" autocapitalize="off"><input class="flags" value="g" spellcheck="false" autocapitalize="off"></div>
<textarea class="text" spellcheck="false" autocapitalize="off"></textarea><div class="status"></div><div class="view"></div><ol class="groups"></ol>
<div class="actions"><button type="button" class="copy">Insert pattern in editor</button></div>`;

if (window.acode) {
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode.addCommand({
			name: "kite-regex-tester",
			description: "Regex tester",
			requiresView: false,
			exec: open,
		});
	});
	acode.setPluginUnmount(ID, () => {
		acode.removeCommand("kite-regex-tester");
		style.remove();
	});
}

function open(view) {
	const root = document.createElement("div");
	root.className = "kite-regex";
	root.innerHTML = HTML;
	const $ = (name) => root.querySelector(`.${name}`);
	const search = findMatches();
	const page = openPage(ID, "Regex Tester", root, search.stop);
	let typing = 0;

	$("pattern").value = localStorage.getItem(PATTERN) || "";
	$("text").value =
		(view && selectedText(view)) || localStorage.getItem(TEXT) || SAMPLE;
	$("copy").onclick = insert;
	root.addEventListener("input", () => {
		clearTimeout(typing);
		typing = setTimeout(run, TYPING_MS);
	});
	run();

	async function run() {
		const [source, flags, text] = ["pattern", "flags", "text"].map(
			(name) => $(name).value,
		);
		localStorage.setItem(PATTERN, source);
		localStorage.setItem(TEXT, text);
		$("groups").textContent = "";
		$("status").classList.remove("err");
		if (!source) {
			$("status").textContent = "Type a pattern";
			$("view").textContent = text;
			return;
		}
		try {
			const result = await search.start(source, flags, text);
			if (result) show(text, result);
		} catch (error) {
			$("status").classList.add("err");
			$("status").textContent = error.message;
		}
	}

	function show(text, { matches, more }) {
		let last = 0;
		$("view").textContent = "";
		for (const [index, whole] of matches) {
			$("view").append(
				text.slice(last, index),
				element("mark", whole || "\u200b"),
			);
			last = index + whole.length;
		}
		$("view").append(text.slice(last));
		$("groups").append(...matches.map(row));
		$("status").textContent = more
			? `The first ${matches.length} matches`
			: `${matches.length} match${matches.length === 1 ? "" : "es"}`;
	}

	function insert() {
		const editor = activeView();
		if (!editor || !$("pattern").value) return;
		page.hide();
		insertAtCursor(editor, `/${$("pattern").value}/${$("flags").value}`);
	}
}

function row([, whole, groups]) {
	const said = groups.map((group, index) => `$${index + 1}=${group}`);
	const $row = element("li", said.length ? ` → ${said.join("  ")}` : "");
	$row.prepend(element("b", JSON.stringify(whole)));
	return $row;
}

function element(name, text) {
	const $element = document.createElement(name);
	$element.textContent = text;
	return $element;
}
