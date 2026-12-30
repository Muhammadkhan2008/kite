import { createSftpProfileUrl, getSftpProfileId } from "lib/sftpProfileUrl";
import vms from "vm/vms";
import { getWorkspace, setProject } from "./workspace";

/**
 * Where the agent and the chat work: a folder on the VM the user chose in the
 * chat, or the project on this phone.
 * @returns {Promise<{url: string, name: string, terminalPath: string|null, vm?: import("vm/vms").Vm}>}
 */
export default async function agentWorkspace() {
	const vm = vms.active();
	return vm ? onVm(vm) : getWorkspace();
}

/** @param {import("vm/vms").Vm} vm */
export function onVm(vm) {
	return {
		url: createSftpProfileUrl(vm.id, vm.folder).replace(/\/+$/, ""),
		name: vm.folder.split("/").filter(Boolean).pop() || "/",
		terminalPath: null,
		vm,
	};
}

/**
 * Goes back to where a chat was.
 * @param {string} url of its workspace
 */
export function goTo(url) {
	const id = getSftpProfileId(url);
	const vm = id && vms.get(id);
	if (vm) {
		const folder = decodeURIComponent(new URL(url).pathname) || "/";
		vms.save({ ...vm, folder });
		vms.use(id);
		return;
	}
	vms.use(null);
	setProject(url);
}
