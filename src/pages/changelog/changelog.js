import "./style.scss";
import Page from "components/page";
import DOMPurify from "dompurify";
import Ref from "html-tag-js/ref";
import actionStack from "lib/actionStack";
import brand from "lib/brand";
import markdownIt from "markdown-it";
import markdownItFootnote from "markdown-it-footnote";
import markdownItTaskLists from "markdown-it-task-lists";

/**
 * Release notes bundled with the app, so the page works offline and does not
 * depend on the (private) source repository.
 */
export default async function Changelog() {
	const body = Ref();
	const version = (
		<div className="changelog-version-selector">
			<span className="status-indicator status-current"></span>
			<span>{BuildInfo.version}</span>
		</div>
	);
	const $page = Page(strings["changelog"], { tail: version });
	const changelogMd = await import("../../../CHANGELOG.md");

	body.onref = () => renderChangelog(changelogMd.default);
	$page.body = <div className="md" id="changelog" ref={body} />;
	app.append($page);

	$page.onhide = function () {
		actionStack.remove("changelog");
	};

	actionStack.push({
		id: "changelog",
		action: $page.hide,
	});

	function renderChangelog(text) {
		const md = markdownIt({ html: true, linkify: true });
		const REPO_URL = `https://github.com/${brand.repo}`;

		md.use(markdownItTaskLists);
		md.use(markdownItFootnote);
		const renderedHtml = md.render(text);
		const content = DOMPurify.sanitize(renderedHtml, {
			RETURN_DOM_FRAGMENT: true,
		});
		for (const link of content.querySelectorAll("a[href]")) {
			if (link.closest("code, pre") || link.childElementCount) continue;
			const href = link.getAttribute("href");
			const pull = href.match(/\/pull\/(\d+)$/);
			if (pull && link.textContent === href) link.textContent = `#${pull[1]}`;
		}
		const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
		const textNodes = [];
		while (walker.nextNode()) textNodes.push(walker.currentNode);
		for (const node of textNodes) {
			if (node.parentElement?.closest("a, code, pre")) continue;
			node.textContent = node.textContent.replace(
				/\bandroid(?=\s+(?:devices?|phones?|tablets?)\b)/gi,
				"mobile",
			);
			const parts = [];
			let start = 0;
			for (const match of node.textContent.matchAll(
				/(?<![\w.+/@#-])(?:@[\w-]+|#\d+)(?![\w/@-]|\.\w)/g,
			)) {
				const reference = match[0];
				const mention = reference.startsWith("@");
				if (
					mention &&
					(reference.length > 40 ||
						!/^@[a-z\d]+(?:-[a-z\d]+)*$/i.test(reference))
				)
					continue;
				const link = document.createElement("a");
				link.href = mention
					? `https://github.com/${reference.slice(1)}`
					: `${REPO_URL}/pull/${reference.slice(1)}`;
				link.textContent = match[0];
				parts.push(node.textContent.slice(start, match.index), link);
				start = match.index + match[0].length;
			}
			if (parts.length) {
				parts.push(node.textContent.slice(start));
				node.replaceWith(...parts);
			}
		}
		body.el.replaceChildren(content);
	}
}
