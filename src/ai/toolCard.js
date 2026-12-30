import diffCounts from "./diffCounts";
import duration from "./duration";
import { argumentPreview, toolHead } from "./toolLabels";

/** Lines of a running command that stay in view. */
const LIVE_LINES = 6;
const MAX_LIVE = 4000;
const SHOW_TIME = 2000;
const OFFER_STOP = 10_000;
const SAY_QUIET = 20_000;

/**
 * One step of the agent: what it does, for how long, a command's output while
 * it runs, and how it ended.
 */
export default class ToolCard {
	/** @type {HTMLElement} */
	$el;
	/** @type {{id: string, name: string, args: object}} */
	call;
	/** @type {{content: string, isError: boolean, added?: number, removed?: number, took?: number, stopped?: boolean, images?: string[]}|null} */
	result = null;
	#$details;
	#$time = <span className="tool-time"></span>;
	#$live = null;
	#output = "";
	#timer = null;

	constructor(call, tool) {
		this.call = call;
		this.#$details = (
			<pre className="tool-details" hidden>
				{argumentPreview(call)}
			</pre>
		);
		this.$el = (
			<div className="tool-card running">
				<div className="tool-head" onclick={() => this.#toggle()}>
					{toolHead(call, tool)}
					{this.#$time}
					<span className="tool-state"></span>
				</div>
				{this.#$details}
			</div>
		);
	}

	/** True when the step did not do what it was for. */
	get failed() {
		if (!this.result || this.result.stopped) return false;
		return this.result.isError || this.exitCode > 0;
	}

	/** Of a finished command, else 0. */
	get exitCode() {
		if (this.call.name !== "run_command" || !this.result) return 0;
		return Number(/^exit code: (-?\d+)/.exec(this.result.content)?.[1] || 0);
	}

	/**
	 * Counts the seconds while it runs.
	 * @param {() => void} [onStop] ends only this step, the task goes on
	 */
	start(onStop) {
		const started = Date.now();
		this.#timer = setInterval(() => {
			const waited = Date.now() - started;
			if (waited >= SHOW_TIME) this.#$time.textContent = duration(waited);
			if (onStop && waited >= OFFER_STOP) this.#offerStop(onStop);
			if (onStop && waited >= SAY_QUIET && !this.#output) {
				this.#showLive(
					"No output yet. Downloads and installs can take minutes on a phone.",
				);
			}
		}, 1000);
	}

	/** New output of the running command. */
	output(text) {
		this.#output = (this.#output + text).slice(-MAX_LIVE);
		const lines = this.#output.trimEnd().split("\n");
		this.#showLive(lines.slice(-LIVE_LINES).join("\n"));
	}

	finish(result) {
		clearInterval(this.#timer);
		this.result = result;
		this.#$live?.remove();
		this.$el.querySelector(".tool-stop")?.remove();
		this.$el.classList.remove("running");
		this.$el.classList.add(result.isError ? "error" : "ok");
		this.$el.classList.toggle("failed", this.failed);
		this.#$time.textContent =
			result.took >= SHOW_TIME ? duration(result.took) : "";
		if (this.exitCode) {
			this.#$time.before(
				<span className="tool-exit">exit {this.exitCode}</span>,
			);
		}
		if (result.stopped) this.#$time.before(<span>stopped</span>);
		this.#$time.before(...diffCounts(result));
		const before = this.#$details.textContent;
		this.#$details.textContent = before
			? `${before}\n\n── result ──\n${result.content}`
			: result.content;
		this.#showPictures(result.images);
		if (this.failed && result.isError) this.#toggle(true);
	}

	#toggle(open = this.#$details.hidden) {
		this.#$details.hidden = !open;
		this.$el.classList.toggle("open", open);
	}

	/** What the agent sees, such as the screen of a VM. */
	#showPictures(images = []) {
		for (const src of images) {
			this.$el.append(
				<img
					className="tool-picture"
					src={src}
					alt="What the agent sees"
					onclick={({ target }) => target.classList.toggle("large")}
				/>,
			);
		}
	}

	#showLive(text) {
		this.#$live ??= this.$el.appendChild(<pre className="tool-live"></pre>);
		this.#$live.textContent = text;
	}

	#offerStop(onStop) {
		if (this.$el.querySelector(".tool-stop")) return;
		this.$el.append(
			<button
				type="button"
				className="tool-stop"
				onclick={(event) => {
					event.target.disabled = true;
					event.target.textContent = "Stopping…";
					onStop();
				}}
			>
				Stop this command
			</button>,
		);
	}
}
