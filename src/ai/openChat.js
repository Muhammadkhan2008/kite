import chats from "./chats";

const SAVE_AFTER = 1500;
const MAX_TITLE = 80;
/** Room for the texts that Undo puts back. */
const MAX_UNDO = 4 * 1024 * 1024;
/** Letters of pictures kept with a chat, so saving stays quick. */
const MAX_PICTURES = 4 * 1024 * 1024;

/**
 * The chat on screen in one mode. It is saved while it grows, because
 * Android may end Kite at any time, and it is back after a restart.
 */
export default class OpenChat {
	#mode;
	#state;
	#key;
	#timer = null;
	#saving = null;

	/**
	 * @param {"agent"|"ask"} mode
	 * @param {() => {messages: object[], project?: string, changeSets?: object[]}} state
	 */
	constructor(mode, state) {
		this.#mode = mode;
		this.#state = state;
		this.#key = `ai.chat.${mode}`;
	}

	get id() {
		return localStorage.getItem(this.#key) || "";
	}

	/** Shows another chat, or none, from now on. */
	use(id) {
		if (id) localStorage.setItem(this.#key, id);
		else localStorage.removeItem(this.#key);
	}

	/** Saves soon; many calls in a row save once. */
	save() {
		this.#timer ??= setTimeout(() => this.flush(), SAVE_AFTER);
	}

	/** Saves now, if anything was waiting for it. */
	flushWaiting() {
		return this.#timer ? this.flush() : this.#saving;
	}

	flush() {
		this.#saving = this.#save();
		return this.#saving;
	}

	async #save() {
		clearTimeout(this.#timer);
		this.#timer = null;
		const state = this.#state();
		if (!state.messages.length) return;
		if (!this.id) this.use(newId());
		try {
			await chats.save({
				...state,
				messages: withNewestPictures(state.messages),
				changeSets: withinLimit(state.changeSets),
				id: this.id,
				mode: this.#mode,
				title: titleOf(state.messages),
				updated: Date.now(),
			});
		} catch (error) {
			console.warn("The chat could not be saved:", error);
		}
	}

	/** Keeps it in the list and starts an empty one. */
	close() {
		void this.flush();
		this.use("");
	}

	read() {
		return this.id ? chats.read(this.id) : null;
	}
}

function newId() {
	const random = Math.random().toString(36).slice(2, 8);
	return `${Date.now().toString(36)}-${random}`;
}

function titleOf(messages) {
	const { prompt, content } = messages[0];
	return (prompt ?? content).trim().split("\n")[0].slice(0, MAX_TITLE);
}

/** Older pictures are only for looking at: the model saw them already. */
function withNewestPictures(messages) {
	let size = 0;
	return [...messages]
		.reverse()
		.map((message) => {
			if (!message.images) return message;
			size += message.images.join("").length;
			if (size <= MAX_PICTURES) return message;
			const { images, ...rest } = message;
			return rest;
		})
		.reverse();
}

/** The newest change sets that fit; Undo of older ones ends with Kite. */
function withinLimit(changeSets = []) {
	const kept = [];
	let size = 0;
	for (const changes of [...changeSets].reverse()) {
		const saved = changes.toJSON();
		for (const { before, after } of saved.files) {
			size += (before?.length || 0) + (after?.length || 0);
		}
		if (size > MAX_UNDO) break;
		kept.unshift(saved);
	}
	return kept;
}
