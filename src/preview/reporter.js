/** Where the preview server receives what went wrong in a page. */
export const PROBLEM_ROUTE = "__kite_problem";

/**
 * Runs inside the previewed page before its own scripts. It is one line, so
 * the line numbers of inline scripts stay those of the file, and plain ES5,
 * so it works in any browser.
 */
const SCRIPT = [
	"(function(){var sent=0;",
	"function send(p){if(++sent>30)return;p.page=location.pathname;",
	'p.message=String(p.message||"Error").slice(0,500);',
	'try{var x=new XMLHttpRequest();x.open("GET","/ROUTE?"+encodeURIComponent(JSON.stringify(p)));x.send()}catch(e){}}',
	"function place(p,stack){",
	'var m=/(https?:\\/\\/[^\\s)]+?):(\\d+):(\\d+)/.exec(String(stack||"").split("\\n").filter(function(l){return l.indexOf("ROUTE")<0&&l.indexOf("_console.js")<0}).join("\\n"));',
	"if(m){p.file=m[1];p.line=+m[2];p.column=+m[3]}return p}",
	'addEventListener("error",function(e){var t=e.target;',
	'if(t&&t!==window){if((t.src||t.href)&&t.className!=="OWN")send({message:"Could not load "+(t.getAttribute("src")||t.getAttribute("href"))});return}',
	"send({message:e.message,file:e.filename,line:e.lineno,column:e.colno})},true);",
	'addEventListener("unhandledrejection",function(e){var r=e.reason;',
	'send(place({message:"Unhandled promise: "+(r&&r.message||r)},r&&r.stack))});',
	"})();",
]
	.join("")
	.replace(/ROUTE/g, PROBLEM_ROUTE);

/**
 * The tag to put first in the page's head.
 * @param {string} own class of the scripts Kite adds: their failures are not the page's
 */
export function reporterTag(own) {
	return `<script class="${own}">${SCRIPT.replace("OWN", own)}</script>`;
}

/**
 * Reads a report from the page. The page may be anyone's, so only plain
 * values of the expected type are kept.
 * @param {string} query the raw query string
 * @returns {{message: string, page: string, path: string, line: number, column: number}|null}
 */
export function readReport(query) {
	let data;
	try {
		data = JSON.parse(decodeURIComponent(String(query || "")));
	} catch {
		return null;
	}
	if (typeof data?.message !== "string") return null;
	return {
		message: data.message.slice(0, 500),
		page: pagePath(data.page),
		path: pagePath(data.file || data.page),
		line: position(data.line),
		column: position(data.column),
	};
}

/** The part of an address below the server, without "/" in front. */
function pagePath(address) {
	const path = String(address || "")
		.replace(/^https?:\/\/[^/]+/, "")
		.split(/[?#]/)[0]
		.replace(/^\/+/, "");
	const name = !path || path.endsWith("/") ? `${path}index.html` : path;
	try {
		return decodeURIComponent(name);
	} catch {
		return name;
	}
}

function position(value) {
	return Number.isInteger(value) && value > 0 ? value : 0;
}
