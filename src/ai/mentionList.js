import "./mentionList.scss";
import projectFiles from "agent/projectFiles";
import { getWorkspace } from "agent/workspace";
import decodeText from "utils/decodeText";
import helpers from "utils/helpers";
import matchFiles from "./matchFiles";
import { mention } from "./mentions";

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
	let shown = [];
	let active = 0;
	const $el = <div className="ai-mentions scroll" hidden={true}></div>;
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
	$input.addEventListener("keydown", onKey);
	$input.addEventListener("blur", hide);
	return { $el, $button, hide };

	async function look() {
		if (typed() === null) return hide();
		show();
		try {
			const { url } = await getWorkspace();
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
		if (query === null) return hide();
		shown = matchFiles(known.paths, query, openFiles(known.root));
		active = 0;
		$el.replaceChildren(...shown.map(row));
		$el.hidden = !shown.length;
		mark();
	}

	function hide() {
		$el.hidden = true;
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
		else hide();
	}

	function onKey(event) {
		if ($el.hidden) return;
		const { key } = event;
		if (key === "ArrowDown" || key === "ArrowUp") {
			const by = key === "ArrowDown" ? 1 : -1;
			active = (active + by + shown.length) % shown.length;
			mark();
		} else if ((key === "Enter" && !event.ctrlKey) || key === "Tab") {
			pick(shown[active]);
		} else if (key === "Escape") {
			hide();
		} else {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
	}

	function mark() {
		[...$el.children].forEach(($row, index) => {
			$row.classList.toggle("active", index === active);
			if (index === active) $row.scrollIntoView?.({ block: "nearest" });
		});
	}

	function row(path) {
		const isFolder = path.endsWith("/");
		const parts = path.split("/").filter(Boolean);
		const name = parts.pop();
		const icon = isFolder
			? helpers.getIconForFolder(name)
			: helpers.getIconForFile(name);
		return (
			<button
				type="button"
				className="ai-mention"
				onmousedown={stay}
				onclick={() => pick(path)}
			>
				<span className={icon}></span>
				<span className="name">{name}</span>
				<span className="folder">{parts.join("/")}</span>
			</button>
		);
	}
}

/** A tap must not close the keyboard. */
function stay(event) {
	event.preventDefault();
}

function openFiles(root) {
	const start = `${root.replace(/\/+$/, "")}/`;
	return (globalThis.editorManager?.files || [])
		.map(({ uri }) => uri)
		.filter((uri) => uri?.startsWith(start))
		.map((uri) => decodeText(uri.slice(start.length)));
}
