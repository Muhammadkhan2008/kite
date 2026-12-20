// Color Palette: build shades, complementary, analogous and triadic colors
// from a base color and insert any of them at the cursor.
(() => {
	const ID = "kite.tools.colors";
	const style = document.createElement("style");
	style.textContent = `.kite-colors{height:100%;overflow:auto;padding:14px;box-sizing:border-box}
.kite-colors .base{display:flex;gap:8px;margin-bottom:14px}
.kite-colors .base input[type=text]{flex:1;min-width:0;background:var(--secondary-color);color:var(--primary-text-color);border:1px solid var(--border-color);border-radius:10px;padding:9px 10px;font:14px var(--editor-font-family,monospace)}
.kite-colors .base input[type=color]{width:46px;height:40px;border:none;background:none;padding:0}
.kite-colors .base button{border:none;border-radius:10px;padding:0 14px;background:var(--active-color);color:var(--button-text-color,#fff);font-weight:700}
.kite-colors h3{margin:16px 2px 8px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--secondary-text-color)}
.kite-colors .row{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:8px}
.kite-colors .sw{border:none;border-radius:10px;height:58px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:6px;font:600 10px var(--editor-font-family,monospace)}
.kite-colors .hint{margin-top:16px;font-size:12px;color:var(--secondary-text-color)}`;

	function hexToHsl(hex) {
		let value = hex.replace("#", "");
		if (value.length === 3) value = [...value].map((c) => c + c).join("");
		const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const l = (max + min) / 2;
		if (max === min) return [0, 0, l * 100];
		const d = max - min;
		const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		return [h * 60, s * 100, l * 100];
	}
	function hslToHex(h, s, l) {
		h = ((h % 360) + 360) % 360;
		s /= 100;
		l /= 100;
		const k = (n) => (n + h / 30) % 12;
		const a = s * Math.min(l, 1 - l);
		const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
		return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
	}
	function palettes(hex) {
		const [h, s, l] = hexToHsl(hex);
		return [
			["Shades", [95, 85, 72, 60, 50, 40, 30, 20, 10].map((light) => hslToHex(h, s, light))],
			["Complementary", [hex, hslToHex(h + 180, s, l)]],
			["Analogous", [-40, -20, 0, 20, 40].map((d) => hslToHex(h + d, s, l))],
			["Triadic", [0, 120, 240].map((d) => hslToHex(h + d, s, l))],
			["Muted", [15, 30, 45, 60].map((sat) => hslToHex(h, sat, l))],
		];
	}
	const valid = (text) => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text.trim());

	function open(view) {
		const Page = acode.require("page");
		const actionStack = acode.require("actionStack");
		const page = Page("Color Palette");
		const selected = view ? view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to).trim() : "";
		const start = valid(selected) ? `#${selected.replace("#", "")}` : localStorage.getItem("kite.colors.last") || "#ff7a5c";
		const root = document.createElement("div");
		root.className = "kite-colors";
		root.innerHTML = '<div class="base"><input type="color"><input type="text" spellcheck="false" autocapitalize="off"><button type="button">Random</button></div><div class="sets"></div><p class="hint">Tap a color to insert it at the cursor.</p>';
		const picker = root.querySelector("input[type=color]");
		const text = root.querySelector("input[type=text]");
		const sets = root.querySelector(".sets");
		function render(hex) {
			hex = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex.toLowerCase();
			picker.value = hex;
			text.value = hex;
			localStorage.setItem("kite.colors.last", hex);
			sets.innerHTML = "";
			for (const [name, colors] of palettes(hex)) {
				const title = document.createElement("h3");
				title.textContent = name;
				const row = document.createElement("div");
				row.className = "row";
				for (const color of colors) {
					const swatch = document.createElement("button");
					swatch.type = "button";
					swatch.className = "sw";
					swatch.style.background = color;
					swatch.style.color = hexToHsl(color)[2] > 55 ? "#111" : "#fff";
					swatch.textContent = color;
					swatch.onclick = () => insert(color);
					row.append(swatch);
				}
				sets.append(title, row);
			}
		}
		function insert(color) {
			const editor = editorManager.editor;
			if (!editor) return;
			const { from, to } = editor.state.selection.main;
			editor.dispatch({ changes: { from, to, insert: color }, selection: { anchor: from + color.length } });
			window.toast?.(`Inserted ${color}`);
			page.hide();
		}
		picker.oninput = () => render(picker.value);
		text.onchange = () => valid(text.value) && render(`#${text.value.trim().replace("#", "")}`);
		root.querySelector("button").onclick = () => render(hslToHex(Math.random() * 360, 55 + Math.random() * 30, 45 + Math.random() * 15));
		render(start);
		page.body = root;
		actionStack.push({ id: ID, action: page.hide });
		page.onhide = () => actionStack.remove(ID);
		app.append(page);
	}

	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode.addCommand({ name: "kite-color-palette", description: "Color palette…", requiresView: false, exec: (view) => (open(view), true) });
	});
	acode.setPluginUnmount(ID, () => {
		acode.removeCommand("kite-color-palette");
		style.remove();
	});
})();
