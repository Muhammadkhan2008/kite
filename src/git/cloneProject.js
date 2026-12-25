import { kiteFolder, setProject } from "agent/workspace";
import toast from "components/toast";
import alert from "dialogs/alert";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import * as alpine from "lib/alpine";
import platform from "lib/platform";
import { addressOf, nameOf } from "./address";
import clone, { freeName, ownRepos } from "./clone";

const TITLE = "Clone repository";
const OTHER = "\n";
const HELP = {
	"sign-in":
		"The server did not let Kite in. Check the address first. For a private repository, sign in to GitHub in Dev Tools (sidebar); an address with git@ needs your SSH key from there.",
};

/** Asks for a repository, copies it to the phone, and opens it as project. */
export default async function cloneProject() {
	if (!platform.localExecution) {
		toast("The Alpine terminal is not available on this device");
		return;
	}
	try {
		await alpine.ensureAlpine();
		const address = await askAddress();
		if (!address) return;
		const wanted = nameOf(address);
		const name = await freeName(wanted);
		if (name !== wanted) {
			const choice = await select(`"${wanted}" is already on this phone`, [
				["open", "Open it", "folder_open"],
				["clone", `Clone again as "${name}"`, "add"],
			]);
			if (!choice) return;
			if (choice === "open") return await open(wanted);
		}
		if (await copy(address, name)) await open(name);
	} catch (error) {
		console.error("Could not clone the repository:", error);
		alert(TITLE, HELP[error.code] || error.message);
	}
}

async function askAddress() {
	loader.create(TITLE, "Looking for your repositories…");
	const own = await ownRepos()
		.catch(() => [])
		.finally(loader.destroy);
	if (own.length) {
		const choice = await select(TITLE, [
			{ value: OTHER, text: "Type an address…", icon: "edit" },
			...own.map(({ nameWithOwner, description, visibility }) => ({
				value: nameWithOwner,
				text: nameWithOwner,
				subText: [visibility.toLowerCase(), description]
					.filter(Boolean)
					.join(" · "),
				icon: visibility === "PUBLIC" ? "folder" : "vpn_key",
			})),
		]);
		if (choice !== OTHER) return choice && addressOf(choice);
	}
	const input = await prompt(TITLE, "", "text", {
		placeholder: "owner/repo or address",
		capitalize: false,
		required: true,
		test: (value) => Boolean(addressOf(value)),
	});
	return input && addressOf(input);
}

/** @returns {Promise<boolean>} false when the user stopped it */
async function copy(address, name) {
	const work = new AbortController();
	const progress = loader.create(`Clone ${name}`, "Connecting…", {
		timeout: 0,
		oncancel: () => work.abort(),
	});
	try {
		return Boolean(
			await clone(address, name, {
				onProgress: progress.setMessage,
				signal: work.signal,
			}),
		);
	} finally {
		if (!work.signal.aborted) loader.destroy();
	}
}

async function open(name) {
	const url = `${await kiteFolder()}/${name}`;
	const [{ default: openFolder }, { default: sidebarApps }] = await Promise.all(
		[import("lib/openFolder"), import("sidebarApps")],
	);
	await openFolder(url, { name, saveState: true, listFiles: true });
	setProject(url);
	sidebarApps.open("files");
}
