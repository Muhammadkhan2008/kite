/** Product identity shown in the UI. Change these to rebrand the app. */
const repo = "Muhammadkhan2008/kite";

export default {
	name: "Kite",
	tagline: "An AI code editor for Android with an Alpine terminal",
	/** GitHub "owner/repo" of the app's source. */
	repo,
	/** GitHub "owner/repo" that publishes signed releases and release/update.json. Empty = off. */
	releasesRepo: repo,
	/** JSON index of installable extensions, see extensions/README.md. */
	extensionsRegistry: `https://raw.githubusercontent.com/${repo}/main/extensions/registry.json`,
	/**
	 * The Kite Cloud server (see cloud/README.md). Empty = "Coming soon".
	 * People who run their own can enter it in Settings › AI Agent.
	 */
	cloudUrl: "https://kite-cloud-tnwl.onrender.com",
	/** Show the account (sign-in) button in the sidebar. */
	accounts: false,
};
