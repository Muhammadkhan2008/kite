import builtins from "builtins";
import settingsPage from "components/settingsPage";
import toast from "components/toast";

/** Lists the bundled extensions with a switch for each. */
export default function builtinExtensionsPage() {
	const extensions = builtins.list();
	const items = extensions.map((extension) => ({
		key: extension.id,
		text: extension.name,
		info: extension.description,
		icon: extension.icon,
		checkbox: builtins.isEnabled(extension.id),
		category: extension.category,
	}));

	const page = settingsPage(
		`Built-in extensions (${extensions.length})`,
		items,
		callback,
		undefined,
		{
			preserveOrder: true,
			pageClassName: "detail-settings-page",
			listClassName: "detail-settings-list",
		},
	);
	page.show();
	return page;

	async function callback(id, enabled) {
		await builtins.setEnabled(id, enabled);
		toast(enabled ? "Extension enabled" : "Extension disabled");
	}
}
