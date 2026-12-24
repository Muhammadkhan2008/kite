import { getThemes } from "cm/themes";
import toast from "components/toast";
import settings from "lib/settings";
import useEditorTheme from "lib/useEditorTheme";

/**
 * "Use this theme" for an installed extension that brought an editor theme.
 * @param {string} name the extension's name
 * @returns {HTMLElement|null}
 */
export default function themeButton(name) {
	const theme = themeOf(name);
	if (!theme) return null;
	const isInUse = () => settings.value.editorTheme === theme.id;
	const $button = (
		<button
			data-type="theme"
			className="btn btn-install"
			onclick={use}
		></button>
	);
	render();
	return $button;

	function use() {
		if (!useEditorTheme(theme.id)) {
			toast("The editor cannot use this theme");
			return;
		}
		render();
	}

	function render() {
		$button.disabled = isInUse();
		$button.replaceChildren(
			<i className={`icon ${isInUse() ? "check" : "color_lenspalette"}`}></i>,
			isInUse() ? "In use" : "Use this theme",
		);
	}
}

/** "Harbor Theme" brings "Harbor". */
function themeOf(name) {
	const wanted = plain(name);
	return getThemes().find(({ caption }) => plain(caption) === wanted);
}

function plain(name) {
	return String(name)
		.toLowerCase()
		.replace(/\btheme\b|[^\p{L}\p{N}]/gu, "");
}
