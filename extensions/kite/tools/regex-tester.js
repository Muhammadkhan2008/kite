// Regex Tester: try a regular expression on sample text and see every match
// and capture group as you type.
(() => {
	const ID = "kite.tools.regex";
	const style = document.createElement("style");
	style.textContent = `.kite-regex{display:flex;flex-direction:column;gap:10px;height:100%;overflow:auto;padding:14px;box-sizing:border-box}
.kite-regex .row{display:flex;gap:8px}
.kite-regex input,.kite-regex textarea{background:var(--secondary-color);color:var(--primary-text-color);border:1px solid var(--border-color);border-radius:10px;padding:9px 10px;font:13px var(--editor-font-family,monospace);box-sizing:border-box}
.kite-regex .pattern{flex:1;min-width:0}.kite-regex .flags{width:64px}
.kite-regex textarea{width:100%;min-height:110px;resize:vertical}
.kite-regex .view{padding:10px;border-radius:10px;border:1px solid var(--border-color);font:13px/1.6 var(--editor-font-family,monospace);white-space:pre-wrap;word-break:break-word}
.kite-regex mark{background:color-mix(in srgb,var(--active-color) 35%,transparent);color:inherit;border-radius:3px}
.kite-regex .status{font-size:12px;color:var(--secondary-text-color)}.kite-regex .err{color:#ff6b6b}
.kite-regex ol{margin:0;padding-left:22px;font:12px/1.6 var(--editor-font-family,monospace);color:var(--secondary-text-color)}
.kite-regex ol b{color:var(--primary-text-color)}
.kite-regex .actions button{border:1px solid var(--border-color);background:none;color:var(--primary-text-color);border-radius:16px;padding:6px 12px;font-size:12px}`;
	const escape = (text) => text.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]);
	function open(view) {
		const Page = acode.require("page");
		const actionStack = acode.require("actionStack");
		const page = Page("Regex Tester");
		const range = view?.state.selection.main;
		const selection = range && !range.empty ? view.state.sliceDoc(range.from, range.to) : "";
		const root = document.createElement("div");
		root.className = "kite-regex";
		root.innerHTML = `<div class="row"><input class="pattern" placeholder="\\b(\\w+)@(\\w+)\\.com" spellcheck="false" autocapitalize="off"><input class="flags" value="g" spellcheck="false" autocapitalize="off"></div>
<textarea class="text" spellcheck="false" autocapitalize="off"></textarea><div class="status"></div><div class="view"></div><ol class="groups"></ol>
<div class="actions"><button type="button" class="copy">Insert pattern in editor</button></div>`;
		const $ = (s) => root.querySelector(s);
		$(".pattern").value = localStorage.getItem("kite.regex.pattern") || "";
		$(".text").value = selection || localStorage.getItem("kite.regex.text") || "Write to hello@kite.dev or team@example.com";
		function run() {
			const source = $(".pattern").value;
			const text = $(".text").value;
			localStorage.setItem("kite.regex.pattern", source);
			localStorage.setItem("kite.regex.text", text);
			$(".groups").innerHTML = "";
			if (!source) {
				$(".status").textContent = "Type a pattern";
				$(".view").innerHTML = escape(text);
				return;
			}
			let re;
			try {
				const flags = [...new Set(`${$(".flags").value.replace(/[^dgimsuyv]/g, "")}g`)].join("");
				re = new RegExp(source, flags);
			} catch (error) {
				$(".status").innerHTML = '<span class="err"></span>';
				$(".status span").textContent = error.message;
				return;
			}
			let html = "";
			let last = 0;
			let count = 0;
			for (const match of text.matchAll(re)) {
				if (count++ > 500) break;
				html += `${escape(text.slice(last, match.index))}<mark>${escape(match[0]) || "&#8203;"}</mark>`;
				last = match.index + match[0].length;
				const li = document.createElement("li");
				li.innerHTML = `<b></b>${match.length > 1 ? " → " : ""}<span></span>`;
				li.querySelector("b").textContent = JSON.stringify(match[0]);
				li.querySelector("span").textContent = match
					.slice(1)
					.map((group, i) => `$${i + 1}=${JSON.stringify(group ?? null)}`)
					.join("  ");
				$(".groups").append(li);
			}
			$(".view").innerHTML = html + escape(text.slice(last));
			$(".status").textContent = `${count} match${count === 1 ? "" : "es"}`;
		}
		root.addEventListener("input", run);
		$(".copy").onclick = () => {
			const editor = editorManager.editor;
			if (!editor || !$(".pattern").value) return;
			const insert = `/${$(".pattern").value}/${$(".flags").value}`;
			const { from, to } = editor.state.selection.main;
			editor.dispatch({ changes: { from, to, insert } });
			page.hide();
		};
		run();
		page.body = root;
		actionStack.push({ id: ID, action: page.hide });
		page.onhide = () => actionStack.remove(ID);
		app.append(page);
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode.addCommand({ name: "kite-regex-tester", description: "Regex tester", requiresView: false, exec: (view) => (open(view), true) });
	});
	acode.setPluginUnmount(ID, () => {
		acode.removeCommand("kite-regex-tester");
		style.remove();
	});
})();
