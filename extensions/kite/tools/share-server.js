// Share Server: give a server running on this phone a public https link
// with a free Cloudflare quick tunnel. No account needed.
(() => {
	const ID = "kite.tools.share";
	const SCRIPT = (port) =>
		[
			"if ! command -v cloudflared >/dev/null; then",
			'case "$(uname -m)" in aarch64) a=arm64;; x86_64) a=amd64;; armv7*|armv8l) a=arm;; *) a=386;; esac',
			'echo "Downloading cloudflared…"',
			'curl -fL --progress-bar -o /usr/local/bin/cloudflared "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$a" && chmod +x /usr/local/bin/cloudflared || exit 1',
			"fi",
			`echo "Sharing http://localhost:${port} — the public link appears below (…trycloudflare.com). Press Ctrl+C to stop."`,
			`cloudflared tunnel --no-autoupdate --url http://localhost:${port}`,
		].join("\n");
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		acode.addCommand({
			name: "kite-share-server",
			description: "Share local server with a public link",
			requiresView: false,
			async exec() {
				const port = await acode.prompt(
					"Port of your server",
					localStorage.getItem("kite.share.port") || "3000",
					"number",
				);
				if (!port || !/^\d{2,5}$/.test(String(port))) return false;
				localStorage.setItem("kite.share.port", String(port));
				const ok = await acode
					.require("terminal")
					.run?.(`clear; sh -c '${SCRIPT(port).replace(/'/g, "'\"'\"'")}'`);
				if (ok === undefined)
					window.toast?.("Update Kite to use this extension");
				return true;
			},
		});
	});
	acode.setPluginUnmount(ID, () => acode.removeCommand("kite-share-server"));
})();
