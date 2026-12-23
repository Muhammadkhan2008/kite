const HEADERS_END = "--kite-headers-end--";
/** More text than this would only make the page slow. */
const SHOWN_BYTES = 1024 * 1024;

/**
 * Sends a request with curl in Alpine, so servers without CORS work too, or
 * with the WebView when there is no Alpine.
 * @param {{method: string, url: string, headers: string[][], body: string}} request
 * @param {(stop: () => void) => void} onStarted gets what stops the request
 * @returns {Promise<{status: number, reason: string, headers: string, body: string, ms: number, size: number}>}
 */
export default async function sendRequest(request, onStarted) {
	const hasAlpine = window.Executor && (await window.Terminal?.isInstalled?.());
	return hasAlpine
		? withCurl(request, onStarted)
		: withFetch(request, onStarted);
}

async function withFetch({ method, url, headers, body }, onStarted) {
	const controller = new AbortController();
	onStarted(() => controller.abort());
	const started = performance.now();
	const response = await fetch(url, {
		method,
		headers: Object.fromEntries(headers),
		body: sendsBody(method) && body ? body : undefined,
		signal: controller.signal,
	});
	const bytes = await response.arrayBuffer();
	return {
		status: response.status,
		reason: response.statusText,
		headers: [...response.headers].map((pair) => pair.join(": ")).join("\n"),
		body: new TextDecoder().decode(bytes.slice(0, SHOWN_BYTES)),
		ms: Math.round(performance.now() - started),
		size: bytes.byteLength,
	};
}

async function withCurl(request, onStarted) {
	const lines = await run(curlScript(request), onStarted);
	const [seconds, size] = lines[0].split(" ").map(Number);
	const end = lines.indexOf(HEADERS_END);
	const [statusLine, ...headers] = lastBlock(lines.slice(1, end));
	const [, status, reason] = /^HTTP\/\S+ (\d+)\s*(.*)/.exec(statusLine) || [];
	return {
		status: Number(status) || 0,
		reason: reason || "",
		headers: headers.join("\n"),
		body: lines.slice(end + 1).join("\n"),
		ms: Math.round(seconds * 1000),
		size,
	};
}

function curlScript({ method, url, headers, body }) {
	const words = method === "HEAD" ? ["--head"] : ["-X", method];
	for (const [name, value] of headers) words.push("-H", `${name}: ${value}`);
	if (sendsBody(method) && body) words.push("--data-raw", body);
	const show = method === "HEAD" ? ":" : `head -c ${SHOWN_BYTES} "$out/body"`;
	return `command -v curl >/dev/null || { echo "curl is missing in Alpine. Install it in the terminal: apk add curl" >&2; exit 127; }
out=$(mktemp -d) || exit 1
curl -gsS --max-time 60 -D "$out/headers" -o "$out/body" -w '%{time_total} %{size_download}\\n' ${words.map(quote).join(" ")} -- ${quote(url)}
code=$?
if [ $code = 0 ]; then cat "$out/headers"; echo ${HEADERS_END}; ${show}; fi
rm -f "$out/headers" "$out/body"; rmdir "$out"
exit $code`;
}

/** @returns {Promise<string[]>} the lines the script printed */
function run(script, onStarted) {
	return new Promise((resolve, reject) => {
		const lines = [];
		const errors = [];
		Executor.BackgroundExecutor.start(
			`sh -c ${quote(script)}`,
			(type, data) => {
				// Android sends one line at a time, without its line break.
				if (type === "stdout") lines.push(data);
				else if (type === "stderr") errors.push(data);
				else if (Number(data) === 0) resolve(lines);
				else reject(new Error(errors.join("\n") || `curl ended with ${data}`));
			},
			true,
		)
			.then((id) =>
				onStarted(() => {
					Executor.BackgroundExecutor.stop(id).catch(console.error);
					reject(new Error("Stopped"));
				}),
			)
			.catch(reject);
	});
}

/** What came before it is "100 Continue" or the answer of a proxy. */
function lastBlock(lines) {
	const text = lines.join("\n").replace(/\r/g, "").trim();
	return text.split(/\n\n+/).at(-1).split("\n");
}

function sendsBody(method) {
	return method !== "GET" && method !== "HEAD";
}

function quote(value) {
	return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}
