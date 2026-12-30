import settingsPage from "components/settingsPage";
import toast from "components/toast";
import alert from "dialogs/alert";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import openFolder from "lib/openFolder";
import remoteStorage from "lib/remoteStorage";
import {
	createSftpProfileUrl,
	getSftpProfileId,
	getSftpProfileInfo,
} from "lib/sftpProfiles";
import checkVm, { describeVm } from "vm/checkVm";
import { listening } from "vm/ports";
import openSite from "vm/site";
import vms from "vm/vms";

const ADD = "add";
const LOCAL = "local";
const VM = "vm:";
const OTHER_PORT = "other";
const TITLE = "Cloud VM";
/** The agent's folder in the user's home. */
const FOLDER = "kite";

/** The page that is open now. */
let shown = null;

/** Settings › AI Agent › Cloud VMs: the user's own servers for the agent. */
export default function vmSettings() {
	const active = vms.active();
	const items = [
		...vms.list().map((vm) => ({
			key: `${VM}${vm.id}`,
			text: vm.name,
			info: `${vm.address} · ${vm.folder}`,
			value: vm.id === active?.id ? "In use" : "",
			icon: "cloud",
			chevron: true,
			category: "Your VMs",
		})),
		{
			key: ADD,
			text: "Add a VM",
			info: "Any Linux server with SSH (AWS, Google Cloud, DigitalOcean, your own PC): IP address, username and password or key",
			icon: "add",
			chevron: true,
			category: "Add",
		},
	];
	shown?.hide();
	const page = settingsPage("Cloud VMs", items, onItem, undefined, {
		preserveOrder: true,
		valueInTail: true,
		pageClassName: "detail-settings-page",
		listClassName: "detail-settings-list",
	});
	shown = page;
	page.onClose(() => {
		if (shown === page) shown = null;
	});
	page.show();
	return page;
}

/** Local or a VM, for the chat. */
export async function choosePlace() {
	const active = vms.active();
	const choice = await select(
		"Where should the agent work?",
		[
			{
				value: LOCAL,
				text: "Local",
				subText: "This phone: your project and the Alpine terminal",
				icon: active ? "phone_android" : "check",
			},
			...vms.list().map((vm) => ({
				value: vm.id,
				text: vm.name,
				subText: vm.address,
				icon: vm.id === active?.id ? "check" : "cloud",
			})),
			{ value: ADD, text: "Add a cloud VM", icon: "add" },
		],
		{ default: active?.id || LOCAL },
	).catch(() => null);
	if (!choice) return;
	if (choice === ADD) await add();
	else vms.use(choice === LOCAL ? null : choice);
}

/** Another folder on the VM; it is made when it does not exist. */
export async function chooseFolder(vm) {
	const folder = await prompt("Folder on the VM", vm.folder, "text", {
		required: true,
		capitalize: false,
		test: (path) => path.trim().startsWith("/"),
	});
	const path = folder?.trim().replace(/(?!^)\/+$/, "");
	if (!path || path === vm.folder) return;
	const changed = { ...vm, folder: path };
	if (await check(changed)) keep(changed);
}

async function onItem(key) {
	if (key === ADD) return add();
	const vm = vms.get(key.slice(VM.length));
	if (vm) await menu(vm);
}

async function menu(vm) {
	const isActive = vms.active()?.id === vm.id;
	const choice = await select(vm.name, [
		["use", isActive ? "Work on this phone again" : "Let the agent work here"],
		["check", "Check the connection"],
		["terminal", "Open a terminal"],
		["files", "Open its folder in the sidebar"],
		["site", "Open its website"],
		["folder", "Change the agent's folder"],
		["edit", "Edit the login"],
		["remove", "Remove"],
	]).catch(() => null);
	switch (choice) {
		case "use":
			vms.use(isActive ? null : vm.id);
			toast(isActive ? "The agent works on this phone" : `Cloud: ${vm.name}`);
			return reopen();
		case "check":
			return check(vm, true);
		case "terminal":
			return openTerminal(vm);
		case "files":
			return openFolder(urlOf(vm), { name: `${vm.name}: ${vm.folder}` });
		case "site":
			return choosePage(vm);
		case "folder":
			return chooseFolder(vm);
		case "edit":
			return edit(vm);
		case "remove":
			return remove(vm);
	}
}

async function add() {
	const added = await remoteStorage.addSftp({ title: TITLE });
	if (!added) return;
	const home = added.home?.startsWith("/") ? added.home : "/tmp";
	const vm = {
		...(await fromStorage(added)),
		folder: `${home.replace(/\/+$/, "")}/${FOLDER}`,
	};
	// Kept even when the check fails, so the login need not be typed again.
	keep(vm);
	if (!(await check(vm, true))) return;
	vms.use(vm.id);
	reopen();
}

async function edit(vm) {
	const changed = await remoteStorage.addSftp({
		title: TITLE,
		alias: vm.name,
		existingProfile: { profileId: vm.id, url: urlOf(vm), name: vm.name },
	});
	if (changed) keep({ ...vm, ...(await fromStorage(changed)) });
}

/** Android asks before it forgets the login. */
async function remove(vm) {
	const isGone = await new Promise((resolve) => {
		sftp.deleteProfile(
			vm.id,
			() => resolve(true),
			() => resolve(false),
		);
	});
	if (!isGone) return;
	vms.remove(vm.id);
	reopen();
	toast("Removed from Kite. The VM itself goes on running at its provider");
}

async function fromStorage({ url, name }) {
	const id = getSftpProfileId(url);
	const { username, hostname, port } = await getSftpProfileInfo(id);
	const at = Number(port) === 22 ? "" : `:${port}`;
	return { id, name, address: `${username}@${hostname}${at}` };
}

/** @returns {Promise<boolean>} */
async function check(vm, tell = false) {
	const facts = await ask(
		vm,
		"Connecting and looking at the machine…",
		(signal) => checkVm(vm, { signal }),
	);
	if (facts && tell) say(vm.name, `Connected.\n${describeVm(facts)}`);
	return !!facts;
}

/** Shows a website of the VM on this phone, through the SSH connection. */
async function choosePage(vm) {
	const found = await ask(vm, "Looking for websites on it…", (signal) =>
		listening(vm, { signal }),
	);
	if (!found) return;
	const port = await choosePort(vm, found);
	if (!port) return;
	await ask(vm, `Opening port ${port}…`, () =>
		openSite(vm, `http://127.0.0.1:${port}/`),
	);
}

async function choosePort(vm, found) {
	const choice = found.length
		? await select(`${vm.name}: open which website?`, [
				...found.map(({ port, program }) => [
					String(port),
					program ? `Port ${port} (${program})` : `Port ${port}`,
				]),
				[OTHER_PORT, "Another port"],
			]).catch(() => null)
		: OTHER_PORT;
	if (choice !== OTHER_PORT) return Number(choice);
	const title = found.length
		? "Port"
		: "No website was found on it. Port of the website";
	return Number(
		await prompt(title, "", "number", {
			required: true,
			test: (port) => port > 0 && port < 65536,
		}),
	);
}

/** What the VM answers; null when it did not, which the user has been told. */
async function ask(vm, message, work) {
	const stop = new AbortController();
	loader.create(vm.name, message, {
		timeout: 3000,
		oncancel: () => stop.abort(),
	});
	try {
		const answer = await work(stop.signal);
		loader.destroy();
		return answer;
	} catch (error) {
		loader.destroy();
		if (!stop.signal.aborted) say(vm.name, error.message);
		return null;
	}
}

async function openTerminal(vm) {
	shown?.hide();
	const { loadTerminalManager } = await import("components/terminal/loader");
	const manager = await loadTerminalManager();
	await manager.createRemoteTerminal({ url: urlOf(vm), name: vm.name });
}

/** An alert shows HTML; what a server sends is only text. */
function say(title, text) {
	const $text = document.createElement("div");
	$text.textContent = text;
	alert(title, $text.innerHTML.replaceAll("\n", "<br>"));
}

function urlOf(vm) {
	return createSftpProfileUrl(vm.id, vm.folder);
}

function keep(vm) {
	vms.save(vm);
	reopen();
}

function reopen() {
	if (shown) vmSettings();
}
