// Encoders: Base64, URL and HTML entity encode/decode for the selection.
(() => {
	const ID = "kite.tools.encoders";
	const toBase64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
	const fromBase64 = (text) =>
		new TextDecoder().decode(Uint8Array.from(atob(text.trim().replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)));
	const html = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
	const COMMANDS = [
		["kite-base64-encode", "Encode: Base64", toBase64],
		["kite-base64-decode", "Decode: Base64", fromBase64],
		["kite-url-encode", "Encode: URL component", encodeURIComponent],
		["kite-url-decode", "Decode: URL component", decodeURIComponent],
		["kite-html-encode", "Encode: HTML entities", (text) => text.replace(/[&<>"']/g, (ch) => html[ch])],
		[
			"kite-html-decode",
			"Decode: HTML entities",
			(text) => new DOMParser().parseFromString(`<!doctype html><body>${text}`, "text/html").body.textContent,
		],
	];
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		for (const [name, description, transform] of COMMANDS) {
			acode.addCommand({
				name,
				description,
				exec(view) {
					const { from, to, empty } = view.state.selection.main;
					if (empty) {
						window.toast?.("Select the text first");
						return false;
					}
					try {
						const insert = transform(view.state.sliceDoc(from, to));
						view.dispatch({ changes: { from, to, insert }, selection: { anchor: from, head: from + insert.length } });
						return true;
					} catch {
						window.toast?.("This text cannot be decoded");
						return false;
					}
				},
			});
		}
	});
	acode.setPluginUnmount(ID, () => {
		for (const [name] of COMMANDS) acode.removeCommand(name);
	});
})();
