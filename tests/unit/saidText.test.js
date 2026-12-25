// @vitest-environment happy-dom
import tag from "html-tag-js";
import { expect, it } from "vitest";

globalThis.tag = tag;
const { default: saidText } = await import("ai/saidText");

it("shows a short message whole", () => {
	const parts = saidText("Fix the <b>footer</b>\nplease");
	expect(parts).toHaveLength(1);
	expect(parts[0].textContent).toBe("Fix the <b>footer</b>\nplease");
	expect(parts[0].className).toBe("ai-said");
});

it("folds a long one, and keeps all of its text", () => {
	for (const text of ["word ".repeat(100), "a\n".repeat(9)]) {
		const [$text, $more] = saidText(text);
		expect($text.textContent).toBe(text);
		expect($text.classList.contains("short")).toBe(true);
		expect($more.textContent).toBe("Show all");
		$more.click();
		expect($text.classList.contains("short")).toBe(false);
		expect($more.textContent).toBe("Show less");
		$more.click();
		expect($text.classList.contains("short")).toBe(true);
	}
});
