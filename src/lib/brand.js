/** Product identity shown in the UI. Change these to rebrand the app. */
const repo = "Muhammadkhan-2008/codenova";

export default {
	name: "CodeNova",
	tagline: "AI agent code editor with a real Linux terminal",
	/** GitHub "owner/repo" of the app's source. */
	repo,
	/** GitHub "owner/repo" whose versioned releases (v1.2.3) the app checks for updates. Empty = off. */
	releasesRepo: "",
	/** JSON index of installable extensions, see extensions/README.md. */
	extensionsRegistry: `https://raw.githubusercontent.com/${repo}/main/extensions/registry.json`,
	/** Show the account (sign-in) button in the sidebar. */
	accounts: false,
};
