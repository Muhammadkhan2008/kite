// HTTP Client: send requests and read responses, like a small Postman.
// Uses curl inside Alpine when it is there, so servers without CORS work too.
(() => {
	const ID = "kite.tools.http";
	const HISTORY = "kite.http.history";
	const style = document.createElement("style");
	style.textContent = `.kite-http{display:flex;flex-direction:column;gap:10px;height:100%;overflow:auto;padding:14px;box-sizing:border-box}
.kite-http .row{display:flex;gap:8px}
.kite-http select,.kite-http input,.kite-http textarea{background:var(--secondary-color);color:var(--primary-text-color);border:1px solid var(--border-color);border-radius:10px;padding:9px 10px;font:13px var(--editor-font-family,monospace);box-sizing:border-box}
.kite-http input{flex:1;min-width:0}
.kite-http textarea{width:100%;min-height:70px;resize:vertical}
.kite-http label{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--secondary-text-color)}
.kite-http .send{border:none;border-radius:10px;padding:0 16px;background:var(--active-color);color:var(--button-text-color,#fff);font-weight:700}
.kite-http .meta{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--secondary-text-color)}
.kite-http .meta b{color:var(--primary-text-color)}
.kite-http .ok{color:#3fb950!important}.kite-http .bad{color:#ff6b6b!important}
.kite-http pre{margin:0;padding:10px;border-radius:10px;background:var(--secondary-color);border:1px solid var(--border-color);font:12px/1.5 var(--editor-font-family,monospace);white-space:pre-wrap;word-break:break-word;max-height:none}
.kite-http .tools{display:flex;gap:8px;flex-wrap:wrap}
.kite-http [hidden]{display:none!important}
.kite-http .tools button{border:1px solid var(--border-color);background:none;color:var(--primary-text-color);border-radius:16px;padding:6px 12px;font-size:12px}`;

	const quote = (value) => `'${String(value).replaceAll("'", `'"'"'`)}'`;

	function parseHeaders(text) {
		return text
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line && line.includes(":"))
			.map((line) => [line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()]);
	}

	async function viaFetch(request) {
		const started = performance.now();
		const response = await fetch(request.url, {
			method: request.method,
			headers: Object.fromEntries(request.headers),
			body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body || undefined,
		});
		const body = await response.text();
		return {
			status: response.status,
			statusText: response.statusText,
			headers: [...response.headers.entries()].map(([k, v]) => `${k}: ${v}`).join("\n"),
			body,
			ms: Math.round(performance.now() - started),
		};
	}

	function viaCurl(request) {
		const parts = ["curl -sS -i --max-time 60 -w '\\n__KITE_TIME__%{time_total}'", `-X ${request.method}`];
		for (const [key, value] of request.headers) parts.push(`-H ${quote(`${key}: ${value}`)}`);
		if (request.body && !["GET", "HEAD"].includes(request.method)) parts.push(`--data-raw ${quote(request.body)}`);
		parts.push(quote(request.url));
		return new Promise((resolve, reject) => {
			let out = "";
			let err = "";
			Executor.BackgroundExecutor.start(
				`sh -c ${quote(parts.join(" "))}`,
				(type, data) => {
					if (type === "stdout") out += data;
					else if (type === "stderr") err += data;
					else if (type === "exit") {
						if (Number(data) !== 0) return reject(new Error(err.trim() || `curl exited with ${data}`));
						resolve(parseCurl(out));
					}
				},
				true,
			).catch(reject);
		});
	}

	function parseCurl(raw) {
		const timeAt = raw.lastIndexOf("\n__KITE_TIME__");
		const ms = timeAt >= 0 ? Math.round(Number(raw.slice(timeAt + 14)) * 1000) : 0;
		let text = timeAt >= 0 ? raw.slice(0, timeAt) : raw;
		// Skip "100 Continue" and redirect blocks; keep the last header block.
		let head = "";
		for (;;) {
			const split = text.search(/\r?\n\r?\n/);
			if (split < 0) break;
			head = text.slice(0, split);
			text = text.slice(text.slice(split).match(/^\r?\n\r?\n/)[0].length + split);
			if (!/^HTTP\/\S+ (1\d\d|30[1278])/.test(head) || !/^HTTP\//.test(text)) break;
		}
		const lines = head.replace(/\r/g, "").split("\n");
		const status = /^HTTP\/\S+ (\d+)\s*(.*)/.exec(lines[0] || "") || [];
		return { status: Number(status[1]) || 0, statusText: status[2] || "", headers: lines.slice(1).join("\n"), body: text, ms };
	}

	function pretty(body) {
		try {
			return JSON.stringify(JSON.parse(body), null, 2);
		} catch {
			return body;
		}
	}

	function open(initial) {
		const Page = acode.require("page");
		const actionStack = acode.require("actionStack");
		const page = Page("HTTP Client");
		const history = JSON.parse(localStorage.getItem(HISTORY) || "[]");
		const last = initial || history[0] || { method: "GET", url: "https://httpbin.org/get", headers: "Accept: application/json", body: "" };
		const root = document.createElement("div");
		root.className = "kite-http";
		root.innerHTML = `<div class="row"><select class="method">${["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].map((m) => `<option>${m}</option>`).join("")}</select><input class="url" type="url" placeholder="https://api.example.com/items" autocapitalize="off" spellcheck="false"><button class="send" type="button">Send</button></div>
<label>Headers (Name: value per line)</label><textarea class="headers" spellcheck="false" autocapitalize="off"></textarea>
<label>Body</label><textarea class="body" spellcheck="false" autocapitalize="off" placeholder='{"name":"Kite"}'></textarea>
<div class="tools"><button type="button" class="history">History</button><button type="button" class="json">JSON header</button></div>
<div class="meta"></div><pre class="out" hidden></pre><details class="resh" hidden><summary class="meta">Response headers</summary><pre class="hdr"></pre></details>
<div class="tools result" hidden><button type="button" class="copy">Copy body</button><button type="button" class="tofile">Open in editor</button></div>`;
		const $ = (selector) => root.querySelector(selector);
		$(".method").value = last.method;
		$(".url").value = last.url;
		$(".headers").value = last.headers;
		$(".body").value = last.body;
		let lastBody = "";

		$(".json").onclick = () => {
			if (!/content-type/i.test($(".headers").value)) $(".headers").value = `${$(".headers").value.trim()}\nContent-Type: application/json`.trim();
		};
		$(".history").onclick = async () => {
			if (!history.length) return window.toast?.("No requests yet");
			const index = await acode.select("Recent requests", history.map((item, i) => [String(i), `${item.method} ${item.url}`]));
			const item = history[Number(index)];
			if (!item) return;
			$(".method").value = item.method;
			$(".url").value = item.url;
			$(".headers").value = item.headers;
			$(".body").value = item.body;
		};
		$(".copy").onclick = () => {
			(window.cordova?.plugins?.clipboard || navigator.clipboard)?.copy?.(lastBody) ?? navigator.clipboard?.writeText(lastBody);
			window.toast?.("Copied");
		};
		$(".tofile").onclick = () => {
			page.hide();
			acode.newEditorFile("response.json", { text: pretty(lastBody) });
		};
		$(".send").onclick = async () => {
			const request = { method: $(".method").value, url: $(".url").value.trim(), headers: parseHeaders($(".headers").value), body: $(".body").value };
			if (!/^https?:\/\//i.test(request.url)) return window.toast?.("Start the URL with http:// or https://");
			const entry = { method: request.method, url: request.url, headers: $(".headers").value, body: request.body };
			const next = [entry, ...history.filter((item) => item.method !== entry.method || item.url !== entry.url)].slice(0, 20);
			history.splice(0, history.length, ...next);
			localStorage.setItem(HISTORY, JSON.stringify(history));
			$(".send").disabled = true;
			$(".meta").textContent = "Sending…";
			try {
				const result = window.Executor ? await viaCurl(request) : await viaFetch(request);
				lastBody = result.body;
				const size = new Blob([result.body]).size;
				$(".meta").innerHTML = `<span class="${result.status < 400 ? "ok" : "bad"}"><b>${result.status}</b> ${result.statusText}</span><span><b>${result.ms}</b> ms</span><span><b>${size > 1024 ? `${(size / 1024).toFixed(1)} KB` : `${size} B`}</b></span>`;
				$(".out").textContent = pretty(result.body) || "(empty body)";
				$(".hdr").textContent = result.headers;
				$(".out").hidden = false;
				$(".resh").hidden = false;
				$(".result").hidden = false;
			} catch (error) {
				$(".meta").innerHTML = '<span class="bad"></span>';
				$(".meta span").textContent = error.message || String(error);
			} finally {
				$(".send").disabled = false;
			}
		};
		page.body = root;
		actionStack.push({ id: ID, action: page.hide });
		page.onhide = () => actionStack.remove(ID);
		app.append(page);
	}

	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode.addCommand({ name: "kite-http-client", description: "HTTP Client: send a request", requiresView: false, exec: () => (open(), true) });
	});
	acode.setPluginUnmount(ID, () => {
		acode.removeCommand("kite-http-client");
		style.remove();
	});
})();
