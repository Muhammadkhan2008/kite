// CSS Animation Preview: pick a @keyframes rule in the current file and watch
// it play on a sample box, with speed and easing controls.
(() => {
	const ID = "kite.tools.cssanim";
	function keyframes(text) {
		const found = [];
		const re = /@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{/g;
		let match;
		while ((match = re.exec(text))) {
			let depth = 1;
			let i = re.lastIndex;
			while (i < text.length && depth) {
				if (text[i] === "{") depth++;
				else if (text[i] === "}") depth--;
				i++;
			}
			found.push({ name: match[1], css: text.slice(match.index, i) });
		}
		return found;
	}
	function preview(rule) {
		const overlay = document.createElement("div");
		overlay.style.cssText =
			"position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px";
		const card = document.createElement("div");
		card.style.cssText =
			"width:min(420px,100%);background:var(--popup-background-color,#1e2430);color:var(--popup-text-color,#fff);border-radius:16px;border:1px solid var(--border-color);padding:14px;display:flex;flex-direction:column;gap:10px";
		const frame = document.createElement("iframe");
		// The rule comes from any file: it may draw, but never run a script.
		frame.setAttribute("sandbox", "");
		frame.style.cssText =
			"width:100%;height:240px;border:none;border-radius:12px;background:#0f141c";
		const controls = document.createElement("div");
		controls.style.cssText =
			"display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:13px";
		const look =
			"padding:6px 8px;border-radius:10px;border:1px solid var(--border-color);background:var(--secondary-color);color:var(--primary-text-color)";
		controls.innerHTML = `<b style="flex:1">${rule.name}</b><select class="d" style="${look}"><option>0.6s</option><option selected>1.5s</option><option>3s</option></select><select class="e" style="${look};min-width:0"><option>ease-in-out</option><option>linear</option><option>ease</option><option>cubic-bezier(.68,-.55,.27,1.55)</option></select><button type="button" style="border:none;border-radius:10px;padding:6px 14px;background:var(--active-color);color:#fff">Close</button>`;
		const render = () => {
			const duration = controls.querySelector(".d").value;
			const easing = controls.querySelector(".e").value;
			const css = rule.css.replaceAll("</", "<\\/");
			frame.srcdoc = `<style>html,body{height:100%;margin:0;display:grid;place-items:center;background:#0f141c}${css}.box{width:84px;height:84px;border-radius:16px;background:linear-gradient(135deg,#ff7a5c,#ffb199);animation:${rule.name} ${duration} ${easing} infinite}</style><div class="box"></div>`;
		};
		controls.querySelector(".d").onchange = render;
		controls.querySelector(".e").onchange = render;
		const close = () => {
			overlay.remove();
			acode.require("actionStack").remove(ID);
		};
		controls.querySelector("button").onclick = close;
		overlay.onclick = (event) => event.target === overlay && close();
		card.append(frame, controls);
		overlay.append(card);
		document.body.append(overlay);
		acode.require("actionStack").push({ id: ID, action: close });
		render();
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-preview-css-animation",
			description: "Preview CSS animation",
			async exec(view) {
				const rules = keyframes(view.state.doc.toString());
				if (!rules.length) {
					window.toast?.("No @keyframes in this file");
					return false;
				}
				const name =
					rules.length === 1
						? rules[0].name
						: await acode.select(
								"Animation",
								rules.map((rule) => [rule.name, rule.name]),
							);
				const rule = rules.find((item) => item.name === name);
				if (rule) preview(rule);
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () =>
		acode.removeCommand("kite-preview-css-animation"),
	);
})();
