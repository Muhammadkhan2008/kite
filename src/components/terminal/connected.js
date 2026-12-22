const PATIENCE = 20000;
const EVERY = 150;
/** Lets the shell print its prompt before something is typed. */
const SETTLE = 200;

/**
 * Waits until a terminal's shell is connected. Typing into one that is not
 * would only show the text, without running it.
 * @param {{isConnected?: boolean}} component
 * @returns {Promise<boolean>} false when it did not connect in time
 */
export default async function waitForConnection(component) {
	const until = Date.now() + PATIENCE;
	while (!component.isConnected) {
		if (Date.now() >= until) return false;
		await pause(EVERY);
	}
	await pause(SETTLE);
	return !!component.isConnected;
}

function pause(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
