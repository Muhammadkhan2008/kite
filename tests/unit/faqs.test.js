// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import strings from "../../src/lang/en-us.json";
import faqData from "../../src/pages/faqs/faqData.js";
import setup from "../helpers/faqsPage";

afterEach(() => {
	for (const page of [...document.body.children]) page.hide?.();
	document.body.replaceChildren();
	vi.useRealTimers();
});

it("renders the bundled FAQs, sanitizes answers, and searches questions and answers", async () => {
	vi.useFakeTimers();
	const { page } = setup([
		{
			q: "Open a folder?",
			a: "Use **Open folder**. [Help](https://example.com/folders)<script>alert(1)</script><img src=x onerror=alert(1)>",
		},
		{ q: "Edit files?", a: "Use the editor." },
	]);
	expect(page.querySelectorAll("details")).toHaveLength(2);
	const first = page.querySelector("details");
	first.open = true;
	first.dispatchEvent(new Event("toggle"));
	expect(first.querySelector("strong").textContent).toBe("Open folder");
	expect(first.querySelector("a").href).toBe("https://example.com/folders");
	expect(first.querySelector("script, [onerror]")).toBeNull();
	expect(page.querySelector(".faq-count").textContent.trim()).toBe("2 results");
	page.querySelector("header button").click();
	const search = document.querySelector("#search-bar input");
	search.value = "EDITOR";
	search.dispatchEvent(new Event("input"));
	await vi.advanceTimersByTimeAsync(500);
	expect(page.querySelectorAll("details")).toHaveLength(1);
	expect(page.querySelector("summary").textContent.trim()).toBe("Edit files?");
	search.value = "missing";
	search.dispatchEvent(new Event("input"));
	await vi.advanceTimersByTimeAsync(500);
	expect(page.querySelector('.faq-list [role="status"]').textContent).toBe(
		strings["no result"],
	);
});

it("ships CodeNova FAQs that never mention the upstream project", () => {
	expect(faqData.length).toBeGreaterThan(5);
	for (const faq of faqData) {
		expect(typeof faq.q).toBe("string");
		expect(typeof faq.a).toBe("string");
		expect(`${faq.q} ${faq.a}`).not.toMatch(/acode/i);
	}
});
