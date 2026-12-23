import terminalPanel from "components/terminalPanel";
import toast from "components/toast";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import { inFolder } from "lib/alpine";
import currentWorkspace from "lib/currentWorkspace";
import platform from "lib/platform";

const NEW_APPS = [
	["web", "HTML, CSS and JavaScript"],
	["java", "Java"],
	["kotlin", "Kotlin"],
];

/** Makes an Android app from the project, or starts a new one, in the terminal. */
export default async function androidApp() {
	if (!platform.localExecution) {
		toast("Making apps needs the Alpine terminal on this device.");
		return;
	}
	const choice = await select("Android app (APK)", [
		["install", "Build this project and install it"],
		["build", "Only build the APK"],
		["new", "Start a new app…"],
	]);
	if (!choice) return;
	if (choice === "new") {
		await startNew();
		return;
	}
	const workspace = await currentWorkspace();
	if (!workspace) return;
	terminalPanel.run(inFolder(`kite-apk ${choice}`, workspace.terminalPath));
}

async function startNew() {
	const kind = await select("New Android app", NEW_APPS);
	if (!kind) return;
	const name = await prompt("Name of the app", "my-app", "text", {
		required: true,
		test: (value) => /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]*$/u.test(value.trim()),
	});
	if (!name) return;
	const folder = `'${name.trim()}'`;
	terminalPanel.run(
		inFolder(`kite-apk new ${kind} ${folder} && kite ${folder}`, "/public"),
	);
}
