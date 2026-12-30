import { quote } from "lib/alpine";
import { capture } from "./remote";

const FACTS = `echo "home=$HOME"
echo "system=$(. /etc/os-release 2>/dev/null; echo "\${PRETTY_NAME:-$(uname -sr)}"), $(uname -m)"
echo "cpus=$(nproc 2>/dev/null || echo '?')"
echo "memory=$(awk '/MemTotal/{printf "%.1f GB", $2/1048576}' /proc/meminfo 2>/dev/null)"
echo "disk=$(df -hP "$HOME" | awk 'NR==2{print $4 " free of " $2}')"
if [ "$(id -u)" = 0 ]; then echo admin=root; elif sudo -n true 2>/dev/null; then echo admin=sudo; else echo admin=no; fi`;

/**
 * Logs in, makes the folder the agent works in, and says what machine it is.
 * @param {import("./vms").Vm} vm
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{home: string, system: string, cpus: string, memory: string, disk: string, admin: string}>}
 */
export default async function checkVm(vm, { signal } = {}) {
	const folder = vm.folder ? `mkdir -p ${quote(vm.folder)} && ` : "";
	const { code, output } = await capture(vm, `${folder}{ ${FACTS}\n}`, {
		timeout: 30,
		signal,
	});
	const facts = Object.fromEntries(
		[...output.matchAll(/^(\w+)=(.*)$/gm)].map(([, name, value]) => [
			name,
			value.trim(),
		]),
	);
	if (code || !facts.home) {
		throw new Error(
			output.trim() || "It answered, but it is not a Linux machine Kite knows",
		);
	}
	return facts;
}

/** The facts in the user's words. */
export function describeVm({ system, cpus, memory, disk, admin }) {
	return [
		system,
		`${cpus} CPU, ${memory} memory, disk ${disk}`,
		admin === "no"
			? "The agent cannot install programs there: this login needs a password for sudo. Use the login root, or allow sudo without a password."
			: "The agent can install programs there.",
	].join("\n");
}
