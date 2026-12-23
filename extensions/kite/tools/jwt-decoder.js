// JWT Decoder: shows the header, payload and expiry of the selected token.
(() => {
	const ID = "kite.tools.jwtdecoder";
	function decodePart(part) {
		const base64 = part
			.replace(/-/g, "+")
			.replace(/_/g, "/")
			.padEnd(Math.ceil(part.length / 4) * 4, "=");
		const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
		return JSON.parse(new TextDecoder().decode(bytes));
	}
	function escape(text) {
		return text.replace(
			/[&<>]/g,
			(ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch],
		);
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-jwt-decode",
			description: "Decode JWT",
			exec(view) {
				const { from, to } = view.state.selection.main;
				const token = view.state
					.sliceDoc(from, to)
					.trim()
					.replace(/^Bearer\s+/i, "");
				const parts = token.split(".");
				if (parts.length < 2) {
					window.toast?.("Select a JWT (header.payload.signature)");
					return false;
				}
				try {
					const header = decodePart(parts[0]);
					const payload = decodePart(parts[1]);
					let expiry = "";
					if (payload.exp) {
						const date = new Date(payload.exp * 1000);
						expiry = `<p><b>${date < new Date() ? "Expired" : "Expires"}:</b> ${date.toLocaleString()}</p>`;
					}
					acode.alert(
						"JWT",
						`${expiry}<p><b>Header</b></p><pre>${escape(JSON.stringify(header, null, 2))}</pre><p><b>Payload</b></p><pre>${escape(JSON.stringify(payload, null, 2))}</pre><p>The signature is not verified.</p>`,
					);
				} catch {
					window.toast?.("This is not a valid JWT");
					return false;
				}
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-jwt-decode"));
})();
