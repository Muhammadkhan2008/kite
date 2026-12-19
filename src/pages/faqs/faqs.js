import "./faqs.scss";
import Page from "components/page";
import searchBar from "components/searchbar";
import DOMPurify from "dompurify";
import defaultStrings from "lang/en-us.json";
import actionStack from "lib/actionStack";
import markdownIt from "markdown-it";
import faqData from "./faqData";

/**
 * Searchable, collapsible help page. Used for the FAQs and the user guide;
 * both ship with the app so they work offline.
 * @param {{title?: string, items?: Array<{q: string, a: string}>, id?: string, open?: boolean}} [options]
 */
export default function FAQs(options = {}) {
	const {
		title = strings.faqs,
		items = faqData,
		id = "faqs",
		open = false,
	} = options;
	const markdown = markdownIt({ linkify: true });
	const search = (
		<button
			type="button"
			className="icon search"
			attr-action="search"
			aria-label={strings.search}
			onclick={showSearch}
			disabled
		/>
	);
	const page = Page(title, { tail: search });
	page.classList.add("faqs-page");
	const status = <p role="status" />;
	const state = (
		<div className="faq-state">
			<span className="icon help" aria-hidden="true" />
			{status}
		</div>
	);
	const list = <div className="faq-list" />;
	let faqs = [];
	let closed = false;
	let hideSearchBar;

	page.body = (
		<main id="faqs-page" className="main scroll">
			{state}
			{list}
		</main>
	);
	page.onhide = cleanup;
	page.ondisconnect = () => hideSearchBar?.();
	actionStack.push({ id, action: page.hide });
	app.append(page);
	load();
	return page;

	function cleanup() {
		if (closed) return;
		closed = true;
		hideSearchBar?.();
		actionStack.remove(id);
	}

	function load() {
		render(items);
	}

	function render(data) {
		faqs = data.map((faq) => ({ ...faq, element: renderFAQ(faq) }));
		search.disabled = !faqs.length;
		state.hidden = !!faqs.length;
		list.replaceChildren(...(faqs.length ? results(faqs) : []));
	}

	function showSearch() {
		if (hideSearchBar || search.disabled) return;
		searchBar(
			list,
			(hide) => {
				hideSearchBar = hide;
			},
			() => {
				hideSearchBar = null;
			},
			(value) => {
				const query = value.trim().toLowerCase();
				page.body.scrollTop = 0;
				return results(
					faqs.filter((faq) =>
						`${faq.q}\n${faq.a}`.toLowerCase().includes(query),
					),
				);
			},
			false,
		);
	}

	function results(matches) {
		if (!matches.length)
			return [
				<div className="faq-state">
					<span className="icon search" aria-hidden="true" />
					<p role="status">{strings["no result"]}</p>
				</div>,
			];
		const key =
			matches.length === 1
				? "search result label singular"
				: "search result label plural";
		const label = strings[key] || defaultStrings[key];
		return [
			<div className="faq-count" role="status">
				{`${matches.length} ${label}`}
			</div>,
			...matches.map((faq) => faq.element),
		];
	}

	function renderFAQ(faq) {
		const answer = <div className="md faq-answer" />;
		const details = (
			<details>
				<summary>
					<span>{faq.q}</span>
					<span className="icon keyboard_arrow_down" aria-hidden="true" />
				</summary>
				{answer}
			</details>
		);
		details.ontoggle = renderAnswer;
		if (open) {
			details.open = true;
			renderAnswer();
		}
		return details;

		function renderAnswer() {
			if (!details.open || answer.childNodes.length) return;
			answer.innerHTML = DOMPurify.sanitize(markdown.render(faq.a));
			for (const link of answer.querySelectorAll("a[href]")) {
				try {
					link.href = new URL(link.getAttribute("href")).href;
				} catch {
					link.removeAttribute("href");
				}
			}
		}
	}
}
