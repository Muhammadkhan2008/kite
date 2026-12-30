// Zen Mode: hides the header, tabs and quick tools so only the code is left.
(() => {
	const ID = "kite.tools.zenmode";
	const CLASS = "kite-zen";
	const style = document.createElement("style");
	style.textContent = `body.${CLASS} #root > header, body.${CLASS} .open-file-list, body.${CLASS} #quick-tools { display: none !important; }
body.${CLASS} #root > main, body.${CLASS} #root > .main { top: 0 !important; height: 100vh !important; min-height: 100vh !important; }
body.${CLASS} .kite-zen-exit { display: flex; }
.kite-zen-exit { display: none; position: fixed; top: 10px; right: 10px; z-index: 120; width: 36px; height: 36px; border-radius: 12px; align-items: center; justify-content: center; background: var(--popup-background-color); color: var(--popup-text-color); border: 1px solid var(--border-color); opacity: .75; }`;
	const exit = document.createElement("span");
	exit.className = "icon fullscreen_exit kite-zen-exit";
	exit.addEventListener("click", toggle);
	function toggle() {
		document.body.classList.toggle(CLASS);
		window.dispatchEvent(new Event("resize"));
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		document.body.append(exit);
		acode.addCommand({
			name: "kite-zen-mode",
			description: "Toggle Zen mode",
			bindKey: { win: "Ctrl-Alt-Z" },
			requiresView: false,
			exec: toggle,
		});
	});
	acode.setPluginUnmount(ID, () => {
		document.body.classList.remove(CLASS);
		style.remove();
		exit.remove();
		acode.removeCommand("kite-zen-mode");
	});
})();
