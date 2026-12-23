/** Stands in for Kite's own toast, which lives inside the app. */
export default function toast(...words) {
	window.toast?.(...words);
}
