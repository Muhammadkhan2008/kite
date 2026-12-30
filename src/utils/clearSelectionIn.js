/**
 * Clears the native selection when it is inside the element.
 * Android closes the keyboard of a text field elsewhere when the page's
 * selection is cleared, and the letters typed after that are lost.
 * @param {HTMLElement} [$el]
 */
export default function clearSelectionIn($el) {
	const selection = document.getSelection();
	if (!$el?.contains(selection?.anchorNode ?? null)) return;
	selection.removeAllRanges();
}
