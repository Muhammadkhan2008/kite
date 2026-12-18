import actionStack from "lib/actionStack";

/**
 * Extensions live in the sidebar. Close the open pages and show them there.
 */
export default async function plugins() {
	if (actionStack.length) await actionStack.pop(actionStack.length);
	const { openWithSearch } = await import("sidebarApps/extensions");
	await openWithSearch("");
}
