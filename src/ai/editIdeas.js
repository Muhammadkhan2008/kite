/** Ready instructions for a change of code: commands and buttons. */
export const IDEAS = {
	fix: { label: "Fix bugs", instruction: "Find and fix bugs in this code." },
	refactor: {
		label: "Refactor",
		instruction:
			"Refactor this code for readability and maintainability without changing behaviour.",
	},
	document: {
		label: "Comments",
		instruction:
			"Add clear documentation comments to this code. Keep the code itself unchanged.",
	},
	types: {
		label: "Types",
		instruction: "Add type annotations (JSDoc for JavaScript) to this code.",
	},
	optimize: {
		label: "Faster",
		instruction: "Optimize this code for performance.",
	},
};
