const LIST = "kite.vms";
const PLACE = "kite.agentPlace";
const listeners = new Set();

/**
 * The user's own servers the agent can work on. Their logins are encrypted
 * by the phone, as SSH profiles; here is only what may be shown.
 * @typedef {object} Vm
 * @property {string} id of its SSH profile
 * @property {string} name
 * @property {string} address user@host:port
 * @property {string} folder where the agent works
 */
export default { list, get, active, use, save, remove, onChange };

/** @returns {Vm[]} */
function list() {
	try {
		return JSON.parse(localStorage.getItem(LIST)) || [];
	} catch {
		return [];
	}
}

function get(id) {
	return list().find((vm) => vm.id === id) || null;
}

/** @returns {Vm|null} the one the agent works on; null is this phone */
function active() {
	return get(localStorage.getItem(PLACE));
}

/** @param {string|null} id null is this phone */
function use(id) {
	if (id) localStorage.setItem(PLACE, id);
	else localStorage.removeItem(PLACE);
	notify();
}

/** @param {Vm} vm new, or in the place of the one with its id */
function save(vm) {
	const all = list();
	const index = all.findIndex(({ id }) => id === vm.id);
	all.splice(index < 0 ? all.length : index, 1, vm);
	localStorage.setItem(LIST, JSON.stringify(all));
	notify();
}

function remove(id) {
	const isActive = active()?.id === id;
	const others = list().filter((vm) => vm.id !== id);
	localStorage.setItem(LIST, JSON.stringify(others));
	if (isActive) use(null);
	else notify();
}

function onChange(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function notify() {
	for (const listener of listeners) listener();
}
