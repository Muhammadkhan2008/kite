import sidebarApps from "sidebarApps";
import acode from "lib/acode";
import settings from "lib/settings";
import extensions from "./extensions";

/**
 * @typedef {object} BuiltinContext
 * @property {(descriptor: object) => void} addCommand
 * @property {(descriptors: object[]) => void} addCommands
 * @property {(app: any[]) => void} addSidebarApp
 * @property {(dispose: () => void) => void} onDispose
 */

/**
 * @typedef {object} BuiltinExtension
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {string} icon
 * @property {string} category
 * @property {(ctx: BuiltinContext) => void | Promise<void>} activate
 */

/** @type {Map<string, () => void>} */
const active = new Map();
const listeners = new Set();

export default {
	list,
	load,
	isEnabled,
	isActive,
	setEnabled,
	onChange,
	get activeCount() {
		return active.size;
	},
};

/** @returns {BuiltinExtension[]} */
function list() {
	return extensions;
}

async function load() {
	for (const extension of extensions) {
		if (isEnabled(extension.id)) await activate(extension);
	}
	notify();
}

function isEnabled(id) {
	return !disabledMap()[id];
}

function isActive(id) {
	return active.has(id);
}

async function setEnabled(id, enabled) {
	const extension = extensions.find((item) => item.id === id);
	if (!extension) return;
	const disabled = { ...disabledMap() };
	if (enabled) delete disabled[id];
	else disabled[id] = true;
	await settings.update({ builtinExtensionsDisabled: disabled }, false);

	if (enabled) await activate(extension);
	else deactivate(id);
	notify();
}

function onChange(callback) {
	listeners.add(callback);
	return () => listeners.delete(callback);
}

function disabledMap() {
	return settings.value.builtinExtensionsDisabled || {};
}

async function activate(extension) {
	if (active.has(extension.id)) return;
	const disposers = [];
	/** @type {BuiltinContext} */
	const ctx = {
		addCommand(descriptor) {
			acode.addCommand(descriptor);
			disposers.push(() => acode.removeCommand(descriptor.name));
		},
		addCommands(descriptors) {
			for (const descriptor of descriptors) ctx.addCommand(descriptor);
		},
		addSidebarApp(app) {
			sidebarApps.add(...app);
			disposers.push(() => sidebarApps.remove(app[1]));
		},
		onDispose(dispose) {
			disposers.push(dispose);
		},
	};
	try {
		await extension.activate(ctx);
		active.set(extension.id, () => {
			for (const dispose of disposers.reverse()) {
				try {
					dispose();
				} catch (error) {
					console.error(error);
				}
			}
		});
	} catch (error) {
		console.error(`Built-in extension ${extension.id} failed:`, error);
		window.log?.("error", `Built-in extension ${extension.id} failed`);
	}
}

function deactivate(id) {
	active.get(id)?.();
	active.delete(id);
}

function notify() {
	for (const callback of listeners) callback();
}
