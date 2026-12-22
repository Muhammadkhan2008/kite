import { openAgent } from "ai/chatPanel";
import toast from "components/toast";
import problems from "preview/problems";

/**
 * The errors of the previewed page: tap one to open its line, or hand all of
 * them to the agent.
 * @param {() => void} close closes the Problems page
 * @returns {{$el: HTMLElement, stop: () => void}}
 */
export default function previewProblems(close) {
	const $el = <div className="preview-problems"></div>;
	const stop = problems.onChange(render);
	render();
	return { $el, stop };

	function render() {
		const { list } = problems;
		$el.replaceChildren(...(list.length ? [section(list)] : []));
	}

	function section(list) {
		return (
			<details open="true" className="single-file">
				<summary>{`Preview (${list.length})`}</summary>
				<div className="preview-actions">
					<button
						type="button"
						onclick={() => {
							close();
							openAgent(problems.prompt());
						}}
					>
						Fix with agent
					</button>
					<button
						type="button"
						className="secondary"
						onclick={() => problems.clear()}
					>
						Clear
					</button>
				</div>
				<div className="problems">{list.map(row)}</div>
			</details>
		);
	}

	function row(problem) {
		const { path, line, column, message, count } = problem;
		return (
			<button
				type="button"
				className="problem"
				onclick={() => void open(problem)}
			>
				<span className="icon error"></span>
				<span data-type="error" className="problem-message">
					{message}
					<small>
						{`${path}${line ? `:${line}:${column}` : ""}${count > 1 ? ` · ${count} times` : ""}`}
					</small>
				</span>
			</button>
		);
	}

	async function open(problem) {
		try {
			await problems.open(problem);
			close();
		} catch (error) {
			toast(error.message);
		}
	}
}
