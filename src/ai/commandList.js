import agentWorkspace from "agent/agentWorkspace";
import commandsOf from "agent/commands";
import pickList from "./pickList";

const TYPED = /^\/([\w:.-]*)$/;
/** An agent can write a command while the message box is open. */
const FRESH = 10_000;

/**
 * Names the commands while a message starts with "/".
 * @param {HTMLTextAreaElement} $input
 * @param {() => void} onChange the text was changed here
 */
export default function commandList($input, onChange) {
	let known = { root: "", commands: [], at: 0 };
	let isOff = false;
	const list = pickList($input, { row, pick });
	$input.addEventListener("input", look);
	$input.addEventListener("click", look);
	return {
		$el: list.$el,
		hide: list.hide,
		/** Ask has no tools for them. */
		set isOff(value) {
			isOff = value;
			if (isOff) list.hide();
		},
	};

	async function look() {
		if (typed() === null) return list.hide();
		show();
		try {
			const workspace = await agentWorkspace();
			const isSame = workspace.url === known.root;
			if (isSame && Date.now() - known.at < FRESH) return;
			known = {
				root: workspace.url,
				commands: isSame ? known.commands : [],
				at: Date.now(),
			};
			if (!isSame) show();
			known.commands = await commandsOf(workspace);
		} catch (error) {
			console.error(error);
		}
		show();
	}

	function show() {
		const query = typed()?.toLowerCase();
		if (query === undefined) return list.hide();
		const starts = ({ name }) => name.toLowerCase().startsWith(query);
		const has = ({ name }) => name.toLowerCase().includes(query);
		const { commands } = known;
		list.show([
			...commands.filter(starts),
			...commands.filter((it) => has(it) && !starts(it)),
		]);
	}

	/** What stands between "/" and the cursor, or null. */
	function typed() {
		if (isOff || document.activeElement !== $input) return null;
		const before = $input.value.slice(0, $input.selectionStart);
		return TYPED.exec(before)?.[1] ?? null;
	}

	function pick({ name }) {
		$input.setRangeText(`/${name} `, 0, $input.selectionStart, "end");
		onChange();
		list.hide();
	}

	function row({ name, about, folder }) {
		return [
			<span
				className={`icon ${folder ? "folder-outline" : "kite-agent"}`}
			></span>,
			<span className="name">{`/${name}`}</span>,
			<span className="folder">{about}</span>,
		];
	}
}
