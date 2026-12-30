import { keepOpen } from "./ports";

const LOOPBACK = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])$/i;

/**
 * Opens a page for the user that runs on this phone or on a VM, also when the
 * VM's firewall keeps it closed. It stays reachable here while Kite runs.
 * @param {import("./vms").Vm|null} vm
 * @param {string} url its address there, such as http://127.0.0.1:3000/
 */
export default async function openSite(vm, url) {
	const port = portOf(url);
	const page = throughTunnel(url, vm ? await keepOpen(vm, port) : port);
	// These bring half of the app with them, and few pages are opened.
	const { default: settings } = await import("lib/settings");
	const { default: browser } = await import("native/browser");
	if (settings.value.previewMode === "browser") system.openInBrowser(page);
	else browser.open(page);
}

/** Whether an address means the machine it is opened on. */
export function isLoopback(url) {
	return LOOPBACK.test(new URL(url).hostname);
}

/** The address of a page of a VM on this phone. */
export function throughTunnel(url, local) {
	const page = new URL(url);
	page.hostname = "127.0.0.1";
	page.port = local;
	return page.href;
}

/** The port of a page, also when it is not written down. */
export function portOf(url) {
	const { port, protocol } = new URL(url);
	return Number(port) || (protocol === "https:" ? 443 : 80);
}
