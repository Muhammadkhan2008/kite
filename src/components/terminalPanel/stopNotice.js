import { shellAlive } from "components/terminal/sessionStop";

/**
 * A bar over a panel tab whose shell did not confirm it stopped. It offers
 * Check status (Android's process list) and Retry, and calls `onStopped`
 * once the shell is known to be gone.
 * @param {HTMLElement} $el the tab's terminal element
 * @param {{name: string, component: import("components/terminal/terminal").default}} session
 * @param {string} error why the stop was not confirmed
 * @param {() => void} onStopped
 */
export default function showStopNotice($el, session, error, onStopped) {
	$el.querySelector(".kite-panel-stop")?.remove();
	const pid = session.component.pid;
	const $text = document.createElement("p");
	const $check = button("Check status", check);
	const $retry = button("Retry", retry);
	const $bar = document.createElement("div");
	$bar.className = "kite-panel-stop";
	$bar.append($text, $check, $retry);
	say(`Stop unconfirmed: ${session.name} (PID ${pid}) may still run. ${error}`);
	$el.append($bar);
	return $bar;

	async function check() {
		const alive = await busy(() => shellAlive(pid));
		if (alive === false) return done();
		say(
			alive
				? `${session.name} (PID ${pid}) is still running. Tap Retry.`
				: "Kite could not read the process list. Tap Retry.",
		);
	}

	async function retry() {
		const result = await busy(() => session.component.terminate());
		if (result.stopped) return done();
		say(`Stop unconfirmed: ${session.name} (PID ${pid}). ${result.error}`);
	}

	function done() {
		$bar.remove();
		onStopped();
	}

	function say(message) {
		$text.textContent = message;
	}

	async function busy(work) {
		$check.disabled = $retry.disabled = true;
		try {
			return await work();
		} finally {
			$check.disabled = $retry.disabled = false;
		}
	}
}

function button(label, onclick) {
	const $button = document.createElement("button");
	$button.type = "button";
	$button.textContent = label;
	$button.onclick = onclick;
	return $button;
}
