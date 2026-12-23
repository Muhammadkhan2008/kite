import { executeCommand, getRegisteredCommands } from "cm/commandRegistry";
import { focusEditorIfEditable } from "cm/editorReadOnly";
import palette from "components/palette";
import escapeHtml from "utils/escapeHtml";
import helpers from "utils/helpers";

export default async function commandPalette() {
	const recentCommands = RecentlyUsedCommands();
	const { editor } = editorManager;
	const wasFocused = editor?.hasFocus ?? false;

	palette(generateHints, onselect, strings["type command"], () => {
		if (wasFocused && editor) focusEditorIfEditable(editor);
	});

	function generateHints() {
		const recent = recentCommands.commands;
		const rank = ({ name }) => {
			const index = recent.indexOf(name);
			return index < 0 ? recent.length : index;
		};

		return [...getRegisteredCommands()]
			.sort((a, b) => rank(a) - rank(b))
			.map(({ name, description, key }) => {
				const label = recent.includes(name)
					? ` data-str="${escapeHtml(strings["recently used"])}"`
					: "";
				const keyLabel = key ? key.split("|")[0] : "";
				return {
					value: name,
					text: `<span${label}>${escapeHtml(description ?? name)}</span><small>${escapeHtml(keyLabel)}</small>`,
				};
			});
	}

	function onselect(value) {
		const executed = executeCommand(value, editorManager.editor);
		if (executed) recentCommands.push(value);
	}
}

function RecentlyUsedCommands() {
	return {
		/**
		 * @returns {string[]}
		 */
		get commands() {
			return (
				helpers.parseJSON(localStorage.getItem("recentlyUsedCommands")) || []
			);
		},
		/**
		 * Saves command to recently used commands
		 * @param {string} command Command name
		 * @returns {void}
		 */
		push(command) {
			const { commands } = this;
			if (commands.length > 10) {
				commands.pop();
			}
			if (commands.includes(command)) {
				commands.splice(commands.indexOf(command), 1);
			}
			commands.unshift(command);
			localStorage.setItem("recentlyUsedCommands", JSON.stringify(commands));
		},
	};
}
