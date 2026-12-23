// HTTP Client: send requests and read responses, like a small Postman.
import { copyText } from "builtins/editorUtils";
import toast from "components/toast";
import jsonText from "utils/jsonText";
import openPage from "../shared/openPage";
import sendRequest from "../shared/sendRequest";

const ID = "kite.tools.http";
const HISTORY = "kite.http.history";
const KEPT = 20;
const CLEAR = "clear";
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const FIRST = {
	method: "GET",
	url: "https://httpbin.org/get",
	headers: "Accept: application/json",
	body: "",
};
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
const HTML = `<div class="row"><select class="method">${METHODS.map((it) => `<option>${it}</option>`).join("")}</select><input class="url" type="url" placeholder="https://api.example.com/items" autocapitalize="off" spellcheck="false"><button class="send" type="button">Send</button></div>
<label>Headers (Name: value per line)</label><textarea class="headers" spellcheck="false" autocapitalize="off"></textarea>
<label>Body</label><textarea class="body" spellcheck="false" autocapitalize="off" placeholder='{"name":"Kite"}'></textarea>
<div class="tools"><button type="button" class="history">History</button><button type="button" class="json">JSON header</button></div>
<div class="meta"></div><pre class="out" hidden></pre><details class="resh" hidden><summary class="meta">Response headers</summary><pre class="hdr"></pre></details>
<div class="tools result" hidden><button type="button" class="copy">Copy body</button><button type="button" class="tofile">Open in editor</button></div>`;

if (window.acode) {
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		acode.addCommand({
			name: "kite-http-client",
			description: "HTTP Client: send a request",
			requiresView: false,
			exec: open,
		});
	});
	acode.setPluginUnmount(ID, () => {
		acode.removeCommand("kite-http-client");
		style.remove();
	});
}

function open() {
	const root = document.createElement("div");
	root.className = "kite-http";
	root.innerHTML = HTML;
	const $ = (name) => root.querySelector(`.${name}`);
	const page = openPage(ID, "HTTP Client", root, () => stop?.());
	let stop = null;
	let answer = "";

	fill(history()[0] || FIRST);
	$("json").onclick = addJsonHeader;
	$("history").onclick = chooseRecent;
	$("copy").onclick = () => copyText(answer);
	$("tofile").onclick = () => {
		page.hide();
		acode.newEditorFile("response.json", { text: answer });
	};
	$("send").onclick = () => (stop ? stop() : send());

	function fill(request) {
		for (const name of Object.keys(FIRST)) $(name).value = request[name];
	}

	function addJsonHeader() {
		const { value } = $("headers");
		if (/content-type/i.test(value)) return;
		$("headers").value = `${value}\nContent-Type: application/json`.trim();
	}

	async function chooseRecent() {
		const recent = history();
		if (!recent.length) return toast("No requests yet");
		const choice = await acode.select("Recent requests", [
			...recent.map(({ method, url }, index) => [
				String(index),
				`${method} ${url}`,
			]),
			[CLEAR, "Clear this list"],
		]);
		if (choice === CLEAR) localStorage.removeItem(HISTORY);
		else if (choice) fill(recent[Number(choice)]);
	}

	async function send() {
		const request = Object.fromEntries(
			Object.keys(FIRST).map((name) => [name, $(name).value]),
		);
		request.url = request.url.trim();
		if (!/^https?:\/\//i.test(request.url)) {
			return toast("Start the URL with http:// or https://");
		}
		remember(request);
		$("send").textContent = "Stop";
		$("meta").textContent = "Sending…";
		stop = () => {};
		try {
			show(
				await sendRequest(
					{ ...request, headers: parseHeaders(request.headers) },
					(stopRequest) => {
						stop = stopRequest;
					},
				),
			);
		} catch (error) {
			$("meta").replaceChildren(note(error.message || String(error), "bad"));
		} finally {
			stop = null;
			$("send").textContent = "Send";
		}
	}

	function show({ status, reason, headers, body, ms, size }) {
		answer = pretty(body);
		$("meta").replaceChildren(
			note(`${status} ${reason}`, status < 400 ? "ok" : "bad"),
			note(`${ms} ms`),
			note(size > 1024 ? `${(size / 1024).toFixed(1)} KB` : `${size} B`),
		);
		$("out").textContent = answer || "(empty body)";
		$("hdr").textContent = headers;
		for (const name of ["out", "resh", "result"]) $(name).hidden = false;
	}
}

function history() {
	try {
		return JSON.parse(localStorage.getItem(HISTORY)) || [];
	} catch {
		return [];
	}
}

function remember(request) {
	const others = history().filter(
		({ method, url }) => method !== request.method || url !== request.url,
	);
	const kept = [request, ...others].slice(0, KEPT);
	localStorage.setItem(HISTORY, JSON.stringify(kept));
}

function parseHeaders(text) {
	return text.split("\n").flatMap((line) => {
		const colon = line.indexOf(":");
		if (colon < 1) return [];
		return [[line.slice(0, colon).trim(), line.slice(colon + 1).trim()]];
	});
}

function pretty(body) {
	try {
		return jsonText(body, { indent: "  " });
	} catch {
		return body;
	}
}

/** The server chose these words: they are shown, never used as HTML. */
function note(text, className = "") {
	const $note = document.createElement("span");
	$note.className = className;
	$note.textContent = text;
	return $note;
}
