import "./installTab.scss";

/** @type {{component: object, file: object}|null} */
let ended = null;

/**
 * What happens to the tab of an installation once it ended. It has no shell,
 * so it goes when a real terminal opens, and offers one until then.
 */
export default { end, leave };

/**
 * @param {{component: object, file: object, container: HTMLElement}} tab
 * @param {boolean} isReady
 * @param {() => Promise<unknown>} next opens a terminal, which tries the
 * installation again when it is still needed
 */
function end(tab, isReady, next) {
	if (tab.component.disposed) return;
	ended = tab;
	const start = async () => {
		$button.disabled = true;
		if (!isReady) leave();
		await next().catch(console.error);
	};
	const $button = (
		<button type="button" onclick={start}>
			{isReady ? "Open a terminal" : "Try again"}
		</button>
	);
	tab.container.append(
		<div className="install-end">
			<span>{isReady ? "Linux is ready." : "Setup did not finish."}</span>
			{$button}
		</div>,
	);
}

/** Takes the tab away; a real terminal took its place. */
function leave() {
	const tab = ended;
	ended = null;
	if (!tab || tab.component.disposed) return;
	tab.file._skipTerminalCloseConfirm = true;
	tab.file.remove(true, { ignorePinned: true });
}
