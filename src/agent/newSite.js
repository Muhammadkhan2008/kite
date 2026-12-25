/** Servers of this phone and of the user's own network. */
const NEAR =
	/^(localhost|\[::1\]|(127|10)(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})$/;

/** Documentation. Nobody else can see which addresses are asked for there. */
const DOCS = new Set([
	"angular.dev",
	"api.github.com",
	"caniuse.com",
	"crates.io",
	"developer.android.com",
	"developer.mozilla.org",
	"doc.rust-lang.org",
	"docs.djangoproject.com",
	"docs.python.org",
	"docs.rs",
	"en.wikipedia.org",
	"expressjs.com",
	"github.com",
	"go.dev",
	"kotlinlang.org",
	"nodejs.org",
	"pkg.go.dev",
	"pkgs.alpinelinux.org",
	"pypi.org",
	"raw.githubusercontent.com",
	"react.dev",
	"registry.npmjs.org",
	"stackoverflow.com",
	"svelte.dev",
	"vite.dev",
	"vuejs.org",
	"wiki.alpinelinux.org",
	"www.npmjs.com",
	"www.typescriptlang.org",
	"www.w3.org",
]);

const ADDRESS = /https?:\/\/[^\s<>"'`()[\]]+/g;

/**
 * The site of an address that the model put together itself, or "". A text in
 * a project or on a page can talk a model into opening an address with the
 * user's keys in it, so the user is asked. An address that the user, a search
 * or a page of an allowed site gave is opened without a question.
 * @param {{isWeb?: boolean}} tool
 * @param {{url?: string}} args
 * @param {object[]} messages the conversation so far
 * @returns {string}
 */
export default function newSite(tool, args, messages) {
	const url = tool.isWeb && parse(args.url);
	if (!url || isKnown(url)) return "";
	const given = messages.some((message) =>
		textsOf(message).some((text) => addresses(text).includes(plain(url))),
	);
	return given ? "" : url.host;
}

/**
 * What did not come from the model. It can write an address in a file and read
 * it again, or have a server, a search or a documentation page repeat it.
 */
function textsOf({ role, auto, prompt, results = [] }) {
	if (role === "user") return auto || !prompt ? [] : [prompt];
	return results
		.filter(({ isError }) => !isError)
		.map(({ name, content }) => {
			if (name === "web_search") return found(content);
			if (name !== "read_url" && name !== "preview_page") return "";
			const from = parse(addresses(content)[0]);
			return from && !isKnown(from) ? content : "";
		});
}

/** The addresses of a search's results, without the words searched for. */
function found(content) {
	if (!content.startsWith("1. ")) return "";
	return content
		.split("\n")
		.filter((line) => /^ {3}https?:\/\/\S+$/.test(line))
		.join("\n");
}

function addresses(text) {
	return (text.match(ADDRESS) || [])
		.map((it) => parse(it.replace(/[.,;:!?*]+$/, "")))
		.filter(Boolean)
		.map(plain);
}

function isKnown({ hostname }) {
	return NEAR.test(hostname) || DOCS.has(hostname);
}

function parse(address) {
	try {
		return new URL(address);
	} catch {
		return null;
	}
}

function plain({ href }) {
	return href.replace(/#.*$/, "").replace(/\/$/, "");
}
