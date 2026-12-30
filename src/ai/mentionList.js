import agentWorkspace from "agent/agentWorkspace";
import projectFiles from "agent/projectFiles";
import decodeText from "utils/decodeText";
import helpers from "utils/helpers";
import matchFiles from "./matchFiles";
import { mention } from "./mentions";
import pickList, { stay } from "./pickList";

const TYPED = /(^|\s)@([^\s@"]*)$/;
/** The agent and the terminal add files all the time. */
const FRESH = 10_000;

/**
 * Names the project's files while "@…" is typed in a message.
 * @param {HTMLTextAreaElement} $input
 * @param {() => void} onChange the text was changed here
 */
export default function mentionList($input, onChange) {
	let known = { root: "", paths: [], at: 0 };
	const list = pickList($input, { row, pick });
	const $button = (
		<span
			className="ai-chip ai-at"
			title="Name a file or folder"
			onmousedown={stay}
			onclick={start}
		>
			<span>@</span>
		</span>
	);
	$input.addEventListener("input", look);
	$input.addEventListener("click", look);
	return { $el: list.$el, $button, hide: list.hide };

	async function look() {
		if (typed() === null) return list.hide();
		show();
		try {
			const { url } = await agentWorkspace();
			const isSame = url === known.root;
			if (isSame && Date.now() - known.at < FRESH) return;
			known = { root: url, paths: isSame ? known.paths : [], at: Date.now() };
			if (!isSame) show();
			known.paths = await projectFiles(url);
		} catch (error) {
			console.error(error);
		}
		show();
	}

	function show() {
		const query = typed();
		if (query === null) return list.hide();
		list.show(matchFiles(known.paths, query, openFiles(known.root)));
	}

	/** What stands between "@" and the cursor, or null. */
	function typed() {
		if (document.activeElement !== $input) return null;
		const before = $input.value.slice(0, $input.selectionStart);
		return TYPED.exec(before)?.[2] ?? null;
	}

	function start() {
		const at = $input.selectionStart;
		const before = $input.value.slice(0, at);
		const gap = !before || /\s$/.test(before) ? "" : " ";
		$input.focus();
		$input.setRangeText(`${gap}@`, at, $input.selectionEnd, "end");
		onChange();
		void look();
	}

	function pick(path) {
		const end = $input.selectionStart;
		const from = end - typed().length - 1;
		const isFolder = path.endsWith("/") && !/\s/.test(path);
		// After a folder the list goes on with what is in it.
		const words = mention(path) + (isFolder ? "" : " ");
		$input.setRangeText(words, from, end, "end");
		onChange();
		if (isFolder) show();
		else list.hide();
	}

	function row(path) {
		const isFolder = path.endsWith("/");
		const parts = path.split("/").filter(Boolean);
		const name = parts.pop();
		const icon = isFolder
			? helpers.getIconForFolder(name)
			: helpers.getIconForFile(name);
		return [
			<span className={icon}></span>,
			<span className="name">{name}</span>,
			<span className="folder">{parts.join("/")}</span>,
		];
	}
}

function openFiles(root) {
	const start = `${root.replace(/\/+$/, "")}/`;
	return (globalThis.editorManager?.files || [])
		.map(({ uri }) => uri)
		.filter((uri) => uri?.startsWith(start))
		.map((uri) => decodeText(uri.slice(start.length)));
}
