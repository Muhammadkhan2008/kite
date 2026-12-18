import EditorFile from "lib/editorFile";

const SCRATCH_STORAGE = "builtin.scratchpad";
const SCRATCH_ID = "builtin-scratchpad";

export const scratchpad = {
	id: "scratchpad",
	name: "Scratchpad",
	description: "A persistent notes tab that autosaves, for snippets and ideas.",
	icon: "edit",
	category: "Productivity",
	activate(ctx) {
		const onChange = (file) => {
			if (file?.id !== SCRATCH_ID) return;
			localStorage.setItem(SCRATCH_STORAGE, file.session.doc.toString());
		};
		editorManager.on("file-content-changed", onChange);
		ctx.onDispose(() => editorManager.off("file-content-changed", onChange));

		ctx.addCommand({
			name: "open-scratchpad",
			description: "Open scratchpad",
			requiresView: false,
			exec() {
				const existing = editorManager.files.find(
					(file) => file.id === SCRATCH_ID,
				);
				if (existing) return existing.makeActive();
				new EditorFile("Scratchpad.md", {
					id: SCRATCH_ID,
					text: localStorage.getItem(SCRATCH_STORAGE) || "# Scratchpad\n\n",
					render: true,
				});
			},
		});
	},
};
