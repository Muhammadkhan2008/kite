import actionStack from "lib/actionStack";

const HIDE_MS = 250;
const EXPAND_PX = 100;

/**
 * Makes a panel come up from below: a drag on its handle closes it or makes it
 * taller, and a tap beside it or the Back key closes it.
 * @param {string} id
 * @param {{$mask: HTMLElement, $panel: HTMLElement, $handle: HTMLElement, onHide: () => void}} options
 */
export default function bottomSheet(id, { $mask, $panel, $handle, onHide }) {
	let visible = false;
	let expanded = false;
	let leaving = 0;
	let startY = 0;
	let currentY = 0;

	$mask.onclick = hide;
	$handle.ontouchstart = onDragStart;
	$handle.onmousedown = onDragStart;

	return {
		show,
		hide,
		get visible() {
			return visible;
		},
	};

	function show() {
		// The last goodbye may still be on its way and would take it off again.
		clearTimeout(leaving);
		expanded = false;
		placeBack();
		$panel.classList.remove("expanded");
		document.body.append($mask, $panel);
		requestAnimationFrame(() => {
			if (!visible) return;
			$mask.classList.add("visible");
			$panel.classList.add("visible");
		});
		if (!visible) actionStack.push({ id, action: hide });
		visible = true;
	}

	function hide() {
		if (!visible) return;
		visible = false;
		$mask.classList.remove("visible");
		$panel.classList.remove("visible");
		actionStack.remove(id);
		leaving = setTimeout(() => {
			$mask.remove();
			$panel.remove();
		}, HIDE_MS);
		onHide();
	}

	function onDragStart(event) {
		startY = pointerY(event);
		currentY = startY;
		$panel.style.transition = "none";
		document.addEventListener("touchmove", onDragMove, { passive: false });
		document.addEventListener("mousemove", onDragMove);
		document.addEventListener("touchend", onDragEnd);
		document.addEventListener("touchcancel", onDragEnd);
		document.addEventListener("mouseup", onDragEnd);
	}

	function onDragMove(event) {
		event.preventDefault();
		currentY = pointerY(event);
		const distance = currentY - startY;
		if (distance > 0) {
			$panel.style.transform = `translateY(${distance}px)`;
		} else if (!expanded) {
			const expansion = Math.min(-distance, EXPAND_PX) / EXPAND_PX;
			$panel.style.maxHeight = `${60 + expansion * 25}vh`;
		}
	}

	function onDragEnd() {
		document.removeEventListener("touchmove", onDragMove);
		document.removeEventListener("mousemove", onDragMove);
		document.removeEventListener("touchend", onDragEnd);
		document.removeEventListener("touchcancel", onDragEnd);
		document.removeEventListener("mouseup", onDragEnd);
		const distance = currentY - startY;
		placeBack();
		if (distance > EXPAND_PX) {
			hide();
		} else if (distance < -50 && !expanded) {
			expanded = true;
			$panel.classList.add("expanded");
		}
	}

	function placeBack() {
		$panel.style.transition = "";
		$panel.style.transform = "";
		$panel.style.maxHeight = "";
	}
}

function pointerY(event) {
	return event.touches ? event.touches[0].clientY : event.clientY;
}
