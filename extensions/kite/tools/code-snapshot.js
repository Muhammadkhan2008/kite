// Code Snapshot: turns the selection (or the file) into a shareable PNG and
// saves it to Downloads.
(() => {
	const ID = "kite.tools.codesnap";
	const KEYWORDS =
		/\b(const|let|var|function|return|if|else|for|while|class|import|from|export|default|async|await|new|try|catch|def|self|fn|pub|use|struct|impl|package|public|private|static|void|int|string|true|false|null|None|True|False)\b/;
	const MAX_LINES = 120;
	const THEMES = {
		Kite: {
			bg: ["#ff7a5c", "#7c5cff"],
			card: "#1e2430",
			text: "#e7eaf0",
			key: "#ff9f87",
			str: "#9ee493",
			com: "#6b7689",
			num: "#f2b84b",
		},
		Ocean: {
			bg: ["#2193b0", "#6dd5ed"],
			card: "#14202b",
			text: "#d8e2ea",
			key: "#5fd3c4",
			str: "#e8c98f",
			com: "#5c7387",
			num: "#f2a37a",
		},
		Paper: {
			bg: ["#f6d365", "#fda085"],
			card: "#fbf7ef",
			text: "#2b2a28",
			key: "#b4442e",
			str: "#3d7a3a",
			com: "#9a9488",
			num: "#a36a00",
		},
	};
	function tokens(line, theme) {
		const out = [];
		const re =
			/(\/\/.*|#.*|\/\*.*?\*\/)|("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|(\s+|.)/g;
		let match;
		while ((match = re.exec(line))) {
			const [text, com, str, num, word] = match;
			let color = theme.text;
			if (com && !/^#[0-9a-f]{3,8}\b/i.test(com)) color = theme.com;
			else if (str) color = theme.str;
			else if (num) color = theme.num;
			else if (word && KEYWORDS.test(word)) color = theme.key;
			out.push([text, color]);
		}
		return out;
	}
	/** Like roundRect, which WebViews before 99 do not have. */
	function card(ctx, left, top, right, bottom, radius) {
		ctx.beginPath();
		ctx.moveTo(left + radius, top);
		ctx.arcTo(right, top, right, bottom, radius);
		ctx.arcTo(right, bottom, left, bottom, radius);
		ctx.arcTo(left, bottom, left, top, radius);
		ctx.arcTo(left, top, right, top, radius);
		ctx.closePath();
		ctx.fill();
	}
	function draw(code, title, theme) {
		const lines = code.replace(/\t/g, "  ").split("\n").slice(0, MAX_LINES);
		const scale = 2;
		const font = 15;
		const lh = 23;
		const ctx0 = document.createElement("canvas").getContext("2d");
		ctx0.font = `${font}px "JetBrains Mono", "Fira Code", monospace`;
		const width = Math.min(
			1600,
			Math.max(480, ...lines.map((l) => ctx0.measureText(l).width + 120)),
		);
		const height = lines.length * lh + 150;
		const canvas = document.createElement("canvas");
		canvas.width = width * scale;
		canvas.height = height * scale;
		const ctx = canvas.getContext("2d");
		ctx.scale(scale, scale);
		const grad = ctx.createLinearGradient(0, 0, width, height);
		grad.addColorStop(0, theme.bg[0]);
		grad.addColorStop(1, theme.bg[1]);
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, width, height);
		ctx.fillStyle = theme.card;
		ctx.shadowColor = "rgba(0,0,0,.35)";
		ctx.shadowBlur = 30;
		ctx.shadowOffsetY = 12;
		card(ctx, 40, 40, width - 40, height - 40, 14);
		ctx.shadowColor = "transparent";
		["#ff5f57", "#febc2e", "#28c840"].forEach((color, i) => {
			ctx.fillStyle = color;
			ctx.beginPath();
			ctx.arc(64 + i * 20, 64, 6, 0, Math.PI * 2);
			ctx.fill();
		});
		ctx.fillStyle = theme.com;
		ctx.font = `13px system-ui, sans-serif`;
		ctx.textAlign = "center";
		ctx.fillText(title, width / 2, 68);
		ctx.textAlign = "left";
		ctx.font = `${font}px "JetBrains Mono", "Fira Code", monospace`;
		lines.forEach((line, index) => {
			let x = 60;
			const y = 106 + index * lh;
			for (const [text, color] of tokens(line, theme)) {
				ctx.fillStyle = color;
				ctx.fillText(text, x, y);
				x += ctx.measureText(text).width;
			}
		});
		return canvas;
	}
	async function save(canvas, name) {
		const blob = await new Promise((resolve) =>
			canvas.toBlob(resolve, "image/png"),
		);
		const buffer = await blob.arrayBuffer();
		const fs = acode.require("fs");
		const dirs = [
			`${window.cordova?.file?.externalRootDirectory || ""}Download/`,
			window.DATA_STORAGE,
		].filter(Boolean);
		for (const dir of dirs) {
			try {
				const url = await fs(dir).createFile(name, buffer);
				return url || `${dir}${name}`;
			} catch {}
		}
		throw new Error("Could not save the image");
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-code-snapshot",
			description: "Code snapshot: save code as an image",
			async exec(view) {
				const { from, to, empty } = view.state.selection.main;
				const code = (
					empty ? view.state.doc.toString() : view.state.sliceDoc(from, to)
				).replace(/\s+$/, "");
				if (!code) return false;
				const theme = await acode.select(
					"Snapshot style",
					Object.keys(THEMES).map((key) => [key, key]),
				);
				if (!theme) return false;
				const title = editorManager.activeFile?.filename || "code";
				if (code.split("\n").length > MAX_LINES) {
					window.toast?.(`The picture shows the first ${MAX_LINES} lines`);
				}
				const canvas = draw(code, title, THEMES[theme]);
				try {
					const path = await save(canvas, `kite-snap-${Date.now()}.png`);
					acode.alert(
						"Snapshot saved",
						`<img src="${canvas.toDataURL()}" style="width:100%;border-radius:8px"><p style="word-break:break-all">${String(
							path,
						)
							.replace(/^file:\/\//, "")
							.replace(/</g, "&lt;")}</p>`,
					);
				} catch (error) {
					window.toast?.(error.message);
				}
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-code-snapshot"));
})();
