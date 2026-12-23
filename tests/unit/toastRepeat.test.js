// @vitest-environment happy-dom

import tag from "html-tag-js";
import { afterEach, expect, it, vi } from "vitest";
import { loadSourceModule } from "../helpers/loadSourceModule";

afterEach(() => {
	document.body.replaceChildren();
});

it("skips a text toast that is already showing or queued", async () => {
	const animate = vi.fn(() => Promise.resolve());
	const { default: toast } = loadSourceModule(
		"src/components/toast/index.js",
		{ "./style.scss": {}, motion: { animate } },
		{ tag, app: document.body, document },
	);

	toast("Copied to clipboard");
	toast("Saved");
	toast("Copied to clipboard");
	toast("Saved");
	expect(document.querySelectorAll("#toast")).toHaveLength(1);

	document.querySelector("#toast").hide();
	await vi.waitFor(() =>
		expect(document.querySelector("#toast")?.textContent.trim()).toBe("Saved"),
	);
	toast("Copied to clipboard");
	document.querySelector("#toast").hide();
	await vi.waitFor(() =>
		expect(document.querySelector("#toast")?.textContent.trim()).toBe(
			"Copied to clipboard",
		),
	);
});

it("shows the next one only once when a toast is closed twice", async () => {
	const { default: toast } = loadSourceModule(
		"src/components/toast/index.js",
		{ "./style.scss": {}, motion: { animate: () => Promise.resolve() } },
		{ tag, app: document.body, document },
	);
	toast("one");
	toast("two");
	toast("three");
	// By hand, and then by its own timer.
	const $one = document.querySelector("#toast");
	$one.hide();
	$one.hide();
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(
		[...document.querySelectorAll("#toast")].map(($) => $.textContent.trim()),
	).toEqual(["two"]);
});
