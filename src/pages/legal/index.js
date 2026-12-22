import "./style.scss";
import Page from "components/page";
import DOMPurify from "dompurify";
import actionStack from "lib/actionStack";
import markdownIt from "markdown-it";

/** Full texts shipped in the app's licenses folder. */
const TEXTS = [
	["web-packages", "JavaScript packages"],
	["acode-mit", "Editor code by Foxdebug (MIT)"],
	["proot-LICENSE", "PRoot (GPL 2.0)"],
	["axs-LICENSE", "AXS terminal server (MIT)"],
	["talloc-LICENSE", "talloc and Synergy (LGPL 3.0)"],
	["native-runtime-LICENSE", "Apache 2.0"],
	["native-runtime-NOTICE", "Apache Cordova notice"],
	["advanced-http-LICENSE", "HTTP library (MIT)"],
	["clipboard-LICENSE", "Clipboard library (MIT)"],
	["buildinfo-LICENSE", "Build info library (MIT)"],
];

export async function privacy() {
	const { default: text } = await import("../../../PRIVACY.md");
	show("privacy", "Privacy", markdown(text));
}

export async function licences() {
	const { default: text } = await import(
		"../../../licenses/android-libraries.md"
	);
	const $texts = (
		<section className="legal-texts">
			<h2>Full licence texts</h2>
			{TEXTS.map(([file, title]) => (
				<button type="button" onclick={() => fullText(file, title)}>
					{title}
				</button>
			))}
		</section>
	);
	show("licences", "Open-source licences", markdown(text), $texts);
}

async function fullText(file, title) {
	const $text = <pre className="legal-full">Loading…</pre>;
	show(`licence-${file}`, title, $text);
	try {
		const response = await fetch(`./licenses/${file}.txt`);
		if (!response.ok) throw new Error(`Not found (${response.status})`);
		$text.textContent = await response.text();
	} catch (error) {
		$text.textContent = `Could not read this text: ${error.message}`;
	}
}

function show(id, title, ...content) {
	const $page = Page(title);
	$page.body = <main className="main scroll legal-page md">{content}</main>;
	actionStack.push({ id, action: $page.hide });
	$page.onhide = () => actionStack.remove(id);
	app.append($page);
}

function markdown(text) {
	const html = markdownIt({ linkify: true }).render(text);
	const $body = <div className="legal-body"></div>;
	$body.append(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true }));
	// The page title already says it.
	$body.querySelector("h1")?.remove();
	return $body;
}
