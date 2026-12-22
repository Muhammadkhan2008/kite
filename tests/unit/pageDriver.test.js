// @vitest-environment happy-dom
import drive from "agent/pageDriver";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** As in the checked page: only the function's own text is there. */
const inPage = new Function(`return ${drive}`)();

beforeEach(() => {
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
		function () {
			const size = this.closest("[hidden]") ? 0 : 20;
			return { left: 0, top: 0, width: size, height: size };
		},
	);
	Element.prototype.scrollIntoView = () => {};
});

describe("using a page like a person", () => {
	it("presses the key that is called *, not the first thing the selector * finds", () => {
		document.body.innerHTML = "<button>7</button><button>*</button>";
		const pressed = [];
		for (const button of document.querySelectorAll("button")) {
			button.onclick = () => pressed.push(button.textContent);
		}
		inPage({ action: "click", target: "7" });
		inPage({ action: "click", target: "*" });
		expect(pressed).toEqual(["7", "*"]);
	});

	it("types into a field by its label, placeholder or selector, and pages notice", () => {
		document.body.innerHTML =
			'<label>Name <input id="a"></label><input placeholder="New task" id="b"><textarea id="c"></textarea>';
		const seen = [];
		document.body.addEventListener("input", (event) =>
			seen.push(event.target.value),
		);
		inPage({ action: "type", target: "Name", text: "Ali" });
		inPage({ action: "type", target: "task", text: "Milk" });
		inPage({ action: "type", target: "#c", text: "Note" });
		expect(seen).toEqual(["Ali", "Milk", "Note"]);
	});

	it("chooses from a list and refuses a choice that is not there", () => {
		document.body.innerHTML =
			'<select name="plan"><option value="a">Free</option><option value="b">Pro</option></select>';
		inPage({ action: "type", target: "plan", text: "pro" });
		expect(document.querySelector("select").value).toBe("b");
		expect(inPage({ action: "type", target: "plan", text: "Max" })).toMatch(
			/^Failed: .*no choice "Max"/,
		);
	});

	it("says what it could not do instead of pretending", () => {
		document.body.innerHTML =
			"<button disabled>Send</button><button hidden>Delete</button><p>Hi</p>";
		expect(inPage({ action: "click", target: "Send" })).toMatch(/is disabled/);
		expect(inPage({ action: "click", target: "Delete" })).toMatch(
			/^Failed: nothing/,
		);
		expect(inPage({ action: "type", target: "p", text: "x" })).toMatch(
			/is not a field/,
		);
		expect(inPage({ action: "read", target: "p" })).toBe("It shows: Hi");
	});

	it("holds a key for a moment, so a game sees it in its next frame", () => {
		vi.useFakeTimers();
		document.body.innerHTML = "";
		const keys = [];
		for (const name of ["keydown", "keyup"]) {
			document.addEventListener(name, ({ code }) =>
				keys.push(`${name} ${code}`),
			);
		}
		inPage({ action: "press", text: " " });
		expect(keys).toEqual(["keydown Space"]);
		vi.advanceTimersByTime(100);
		vi.useRealTimers();
		expect(keys).toEqual(["keydown Space", "keyup Space"]);
	});

	it("lists what can be used, with its state", () => {
		document.body.innerHTML =
			'<h1>Shop</h1><input aria-label="Search" value="tea"><input type="checkbox" name="gift" checked><button disabled>Buy</button><button hidden>Admin</button>';
		expect(inPage({ action: "look" }).controls).toEqual([
			'text field "Search" = "tea"',
			'checkbox field "gift" (on)',
			'button "Buy" (disabled)',
		]);
	});
});
