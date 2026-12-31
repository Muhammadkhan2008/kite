import pathsOf from "agent/readPaths";
import diffCounts from "./diffCounts";
import { isCommand } from "./toolLabels";

/** Fewer steps than this are shown as they are. */
const FOLD_FROM = 3;
const LOOKS = {
	read_file: "read_file",
	open_file: "read_file",
	list_files: "list_files",
	search_text: "search_text",
	web_search: "search_text",
	read_url: "read_url",
};
const EDITS = new Set(["write_file", "edit_file", "delete_path"]);

/**
 * Steps that follow each other. More than a few fold to one line that says
 * what they did; a running step, the newest one and questions stay in view.
 */
export default class StepGroup {
	/** @type {HTMLElement} */
	$el;
	/** @type {import("./toolCard").default[]} */
	#cards = [];
	#$summary = <span className="steps-summary"></span>;

	constructor() {
		this.$el = (
			<div className="ai-steps live folded">
				<button
					type="button"
					className="steps-head"
					hidden
					onclick={() => this.$el.classList.toggle("folded")}
				>
					<span className="icon keyboard_arrow_right" aria-hidden="true"></span>
					{this.#$summary}
				</button>
			</div>
		);
	}

	/** @param {import("./toolCard").default} card */
	add(card) {
		this.#cards.push(card);
		if (!card.$el.isConnected) this.$el.append(card.$el);
		this.refresh();
	}

	/** Something that is not a step yet, like a question about one. */
	append($child) {
		this.$el.append($child);
	}

	refresh() {
		this.$el.querySelector(".steps-head").hidden =
			this.#cards.length < FOLD_FROM;
		this.#$summary.replaceChildren(...summary(this.#cards));
	}

	/** Nothing more comes: the newest step folds as well. */
	close() {
		this.$el.classList.remove("live");
		if (this.#cards.length < FOLD_FROM) this.$el.classList.remove("folded");
	}
}

/** "Edited 2 files +45 −3 · explored 4 files · ran 1 command · 1 failed" */
function summary(cards) {
	const edited = new Set();
	const read = new Set();
	const count = {
		list_files: 0,
		search_text: 0,
		read_url: 0,
		run: 0,
		other: 0,
	};
	let added = 0;
	let removed = 0;
	for (const { call, result } of cards) {
		const look = LOOKS[call.name];
		if (EDITS.has(call.name)) edited.add(call.args?.path);
		else if (look === "read_file")
			for (const path of pathsOf(call.args)) read.add(path);
		else if (look) count[look]++;
		else if (isCommand(call)) count.run++;
		else count.other++;
		added += result?.added || 0;
		removed += result?.removed || 0;
	}
	const parts = [
		edited.size && `Edited ${many(edited.size, "file")}`,
		read.size && `read ${many(read.size, "file")}`,
		count.list_files && `listed ${many(count.list_files, "folder")}`,
		count.search_text &&
			`searched ${count.search_text > 1 ? `${count.search_text} times` : "once"}`,
		count.read_url && `read ${many(count.read_url, "page")}`,
		count.run && `ran ${many(count.run, "command")}`,
		count.other && many(count.other, "other step"),
	].filter(Boolean);
	const failed = cards.filter((card) => card.failed).length;
	const text = parts.join(" · ");
	const nodes = [<span>{text[0].toUpperCase() + text.slice(1)}</span>];
	nodes.push(...diffCounts({ added, removed }));
	if (failed) nodes.push(<span className="steps-failed">{failed} failed</span>);
	return nodes;
}

function many(count, noun) {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
