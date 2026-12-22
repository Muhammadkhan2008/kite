import toast from "./toast";

/**
 *
 * @param {string} id
 * @param {string|HTMLElement|(hide: ()=>void)=>HTMLElement} message
 * @returns
 */
export default function tutorial(id, message) {
	if (localStorage.getItem(id) === "true") return;
	localStorage.setItem(id, "true");

	if (typeof message === "function") {
		message = message(toast.hide);
	}

	// A plain tip goes away by itself; one with buttons waits for a tap.
	const seconds = typeof message === "string" && 12;
	toast(message, seconds && seconds * 1000, "#17c", "#fff");
}
