const GITHUB =
	/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+)(?=[/?#]|$)|^([\w-]+)\/([\w.-]+)$/;
/** Git runs a program for some other kinds of address, such as "ext::". */
const ANY = /^(?:https?:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:)[\w.@:/~+%-]+$/;

/**
 * What to clone, from "owner/repo", a page on GitHub, or an address for Git.
 * @param {string} input
 * @returns {string|null}
 */
export function addressOf(input) {
	const text = String(input || "")
		.trim()
		.replace(/^git\s+clone\s+/, "")
		.replace(/\/+$/, "");
	const [, owner, repo, owner2 = owner, repo2 = repo] = GITHUB.exec(text) || [];
	if (owner2 && !/^\.*$/.test(repo2)) {
		return `https://github.com/${owner2}/${repo2.replace(/\.git$/, "")}`;
	}
	return ANY.test(text) ? text : null;
}

/** The folder Git would make for an address. */
export function nameOf(address) {
	const last = address.split(/[/:]/).pop();
	const name = last.replace(/\.git$/, "").replace(/[^\w.-]/g, "-");
	return /^\.*$/.test(name) ? "project" : name;
}
