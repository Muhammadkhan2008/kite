/**
 * Does one thing on a page the way a person does, or looks at it. This runs
 * inside the checked page: it is sent as text, so it may only use what is in
 * it and what every page has.
 * @param {{action: string, target?: string, text?: string}} step
 * @returns {string | number | {title: string, text: string, controls: string[], asked: string[]}} what
 * happened ("Failed: …" when it did not work), or for "look" what is on screen
 */
export default function drive({ action, target = "", text = "" }) {
	const CONTROLS =
		"button, a[href], input, select, textarea, summary, label, [role=button], [role=tab], [onclick], [tabindex], [contenteditable]";
	const KEYS = {
		Enter: 13,
		Escape: 27,
		" ": 32,
		ArrowLeft: 37,
		ArrowUp: 38,
		ArrowRight: 39,
		ArrowDown: 40,
	};
	const controls = [...document.querySelectorAll(CONTROLS)].filter(isShown);
	if (action === "look") return look();
	if (action === "still") return still();
	if (action === "scroll") return scroll();
	if (action === "press") return press((target && find()) || focused());
	const el = find();
	if (!el) return `Failed: nothing on the page is called "${target}"`;
	if (action === "read") {
		return `It shows: ${"value" in el && isField(el) ? el.value : el.innerText}`;
	}
	if (el.disabled) return `Failed: "${target}" is disabled`;
	el.scrollIntoView({ block: "center" });
	return action === "type" ? type(el) : click(el);

	function look() {
		return {
			title: document.title,
			text: (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").trim(),
			asked: askedFor(),
			controls: controls
				.filter((el) => el.tagName !== "LABEL")
				.map((el) => {
					const kind = el.tagName === "INPUT" ? `${el.type} field` : el.tagName;
					const name = names(el).find(Boolean) || "";
					const off = el.disabled ? " (disabled)" : "";
					return `${kind.toLowerCase()} "${name.slice(0, 60)}"${stateOf(el)}${off}`;
				}),
		};
	}

	/**
	 * A picture of the page leaves out what a canvas shows: its content becomes
	 * its background. After the page's own drawing, or a 3D canvas is empty.
	 */
	function still() {
		const canvases = [...document.querySelectorAll("canvas")].filter(isShown);
		requestAnimationFrame(() => {
			for (const canvas of canvases) {
				try {
					canvas.style.background = `0 0 / 100% 100% url(${canvas.toDataURL()})`;
				} catch {
					// It shows a picture of another site, which nobody may read.
				}
			}
		});
		return document.querySelectorAll("video, iframe").length;
	}

	/** To what is wanted, to "top" or "bottom", or one screen further. */
	function scroll() {
		const page = document.scrollingElement || document.body;
		const box =
			page.scrollHeight > page.clientHeight + 1
				? page
				: [...document.querySelectorAll("body *")].find(canScroll) || page;
		const ends = { top: 0, bottom: box.scrollHeight };
		const end = ends[target.trim().toLowerCase()];
		if (target && end === undefined) {
			const el = find();
			if (!el) return `Failed: nothing on the page is called "${target}"`;
			el.scrollIntoView({ block: "start", behavior: "instant" });
			return "Scrolled there";
		}
		const next = box.scrollTop + box.clientHeight * 0.85;
		box.scrollTo({ top: end ?? next, behavior: "instant" });
		const rest = box.scrollHeight - box.scrollTop - box.clientHeight;
		return rest > 1
			? `Scrolled, ${Math.round(rest)} pixels follow`
			: "At the end";
	}

	function canScroll(el) {
		return (
			el.scrollHeight > el.clientHeight + 1 &&
			/auto|scroll/.test(getComputedStyle(el).overflowY)
		);
	}

	/** @returns {string[]} other servers the page took something from */
	function askedFor() {
		const origins = performance
			.getEntriesByType("resource")
			.map(({ name }) => /^https?:\/\/[^/]+/.exec(name)?.[0])
			.filter((origin) => origin && origin !== location.origin);
		return [...new Set(origins)];
	}

	function stateOf(el) {
		if (/^(checkbox|radio)$/.test(el.type))
			return el.checked ? " (on)" : " (off)";
		if (!isField(el) || !("value" in el)) return "";
		return ` = "${el.value.slice(0, 100)}"`;
	}

	/** By what is written on it, else as a CSS selector: "*" may be a key. */
	function find() {
		const wanted = target.trim().toLowerCase();
		const same = (name) => name.toLowerCase() === wanted;
		const list = action === "type" ? controls.filter(isField) : controls;
		return (
			list.find((el) => names(el).some(same)) ||
			select() ||
			list.find((el) =>
				names(el).some((name) => name.toLowerCase().includes(wanted)),
			) ||
			[...document.querySelectorAll("body *")]
				.reverse()
				.find((el) => isShown(el) && same(tidy(el.innerText)))
		);
	}

	function select() {
		try {
			return document.querySelector(target);
		} catch {
			return null;
		}
	}

	/** @returns {string[]} what a person or the code may call it */
	function names(el) {
		const written = isField(el) ? "" : el.innerText;
		const label = el.labels?.[0]?.innerText.replace(el.innerText || "", "");
		const value = /^(button|submit|reset)$/.test(el.type) ? el.value : "";
		const attributes = ["aria-label", "placeholder", "title", "name", "id"];
		return [
			written,
			label,
			value,
			...attributes.map((name) => el.getAttribute(name)),
		].map(tidy);
	}

	function tidy(value) {
		return String(value || "")
			.trim()
			.replace(/\s+/g, " ");
	}

	function isShown(el) {
		const box = el.getBoundingClientRect();
		return box.width > 0 && box.height > 0;
	}

	function isField(el) {
		return (
			(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) &&
				!/^(button|submit|reset)$/.test(el.type)) ||
			el.isContentEditable === true
		);
	}

	function focused() {
		return document.activeElement || document.body;
	}

	function click(el) {
		const box = el.getBoundingClientRect();
		const at = {
			clientX: box.left + box.width / 2,
			clientY: box.top + box.height / 2,
		};
		const init = { bubbles: true, cancelable: true, ...at };
		el.dispatchEvent(new PointerEvent("pointerdown", init));
		const goOn = touch(el, at);
		el.dispatchEvent(new PointerEvent("pointerup", init));
		// A page that handled the touch itself gets no click, as on a phone.
		if (!goOn) return "Clicked";
		el.dispatchEvent(new MouseEvent("mousedown", init));
		el.focus?.();
		el.dispatchEvent(new MouseEvent("mouseup", init));
		if (el.click) el.click();
		else el.dispatchEvent(new MouseEvent("click", init));
		return "Clicked";
	}

	function touch(el, at) {
		if (!window.Touch) return true;
		const point = new Touch({ identifier: 1, target: el, ...at });
		const send = (name, touches) =>
			el.dispatchEvent(
				new TouchEvent(name, {
					touches,
					targetTouches: touches,
					changedTouches: [point],
					bubbles: true,
					cancelable: true,
				}),
			);
		const started = send("touchstart", [point]);
		return send("touchend", []) && started;
	}

	function type(el) {
		if (!isField(el)) return `Failed: "${target}" is not a field`;
		let value = text;
		if (el.tagName === "SELECT") {
			const wanted = text.trim().toLowerCase();
			const option = [...el.options].find((one) =>
				[tidy(one.text), one.value].some((it) => it.toLowerCase() === wanted),
			);
			if (!option) return `Failed: "${target}" has no choice "${text}"`;
			value = option.value;
		}
		el.focus();
		if ("value" in el) {
			// React only notices a value set the browser's own way.
			const own = Object.getPrototypeOf(el);
			Object.getOwnPropertyDescriptor(own, "value").set.call(el, value);
		} else {
			el.textContent = value;
		}
		el.dispatchEvent(new Event("input", { bubbles: true }));
		el.dispatchEvent(new Event("change", { bubbles: true }));
		return `Typed "${text}"`;
	}

	function press(el) {
		const key = text || "Enter";
		const keyCode = KEYS[key] || key.toUpperCase().charCodeAt(0);
		const letter = /^[a-z]$/i.test(key) && `Key${key.toUpperCase()}`;
		const digit = /^\d$/.test(key) && `Digit${key}`;
		const code = letter || digit || (key === " " ? "Space" : key);
		const send = (name) =>
			el.dispatchEvent(
				new KeyboardEvent(name, {
					key,
					code,
					keyCode,
					which: keyCode,
					bubbles: true,
					cancelable: true,
				}),
			);
		const goOn = send("keydown");
		// Held for a moment: a game looks at its keys once per frame.
		setTimeout(() => send("keyup"), 100);
		// The browser itself only sends a form for a real key.
		if (goOn && key === "Enter" && el.tagName === "INPUT" && el.form) {
			const button = el.form.querySelector("[type=submit], button:not([type])");
			if (button) button.click();
			else el.form.requestSubmit?.();
		}
		return `Pressed ${key === " " ? "Space" : key}`;
	}
}
