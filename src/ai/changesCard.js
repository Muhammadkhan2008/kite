import { countLines, diffLines } from "agent/changes";
import { undoIo } from "agent/fileText";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import openFile from "lib/openFile";

const MAX_DIFF_LINES = 400;

/**
 * The review card for one agent task: every changed file with its diff,
 * and Keep / Undo per file or for all of them.
 * @param {import("agent/changes").default} changes
 * @param {object} workspace
 * @param {(text: string) => void} tellAgent passes what the user did to the
 * agent's next turn
 * @param {() => void} [onDecided] after Keep or Undo
 * @returns {HTMLElement}
 */
export default function changesCard(
	changes,
	workspace,
	tellAgent,
	onDecided = () => {},
) {
	const io = undoIo(workspace);
	const $files = <div className="ai-changes-files"></div>;
	const $head = <div className="ai-changes-head"></div>;
	const $card = (
		<div className="ai-changes" data-changes={changes.id}>
			{$head}
			{$files}
		</div>
	);
	render();
	return $card;

	function render() {
		const { files, added, removed } = changes.stats();
		const pending = changes.pending.length;
		$head.replaceChildren(
			<span className="icon edit"></span>,
			<span className="ai-changes-title">
				{files === 1 ? "1 file changed" : `${files} files changed`}
			</span>,
			<span className="ai-diff-count add">+{added}</span>,
			<span className="ai-diff-count del">−{removed}</span>,
			pending ? (
				<span className="ai-changes-actions">
					<button type="button" onclick={undoAll}>
						Undo all
					</button>
					<button type="button" className="keep" onclick={keepAll}>
						Keep all
					</button>
				</span>
			) : (
				<span className="ai-changes-done">Reviewed</span>
			),
		);
		$files.replaceChildren(...changes.files.map(fileRow));
	}

	function fileRow(file) {
		const { added, removed } = countLines(file);
		const kind =
			file.before === null && file.after !== null
				? "new"
				: file.after === null
					? "deleted"
					: "";
		const $diff = <div className="ai-diff" hidden></div>;
		const $row = (
			<div className={`ai-change-file ${file.state}`}>
				<div className="ai-change-row">
					<button
						type="button"
						className="ai-change-name"
						title="Open the file"
						onclick={() =>
							file.after !== null && openFile(file.url, { render: true })
						}
					>
						{file.path}
					</button>
					{kind && <span className={`ai-change-kind ${kind}`}>{kind}</span>}
					<span className="ai-diff-count add">+{added}</span>
					<span className="ai-diff-count del">−{removed}</span>
				</div>
				<div className="ai-change-btns">
					<button
						type="button"
						className="ai-change-btn"
						onclick={() => toggleDiff(file, $diff)}
					>
						Diff
					</button>
					{file.state === "pending" ? (
						[
							<button
								type="button"
								className="ai-change-btn"
								disabled={!file.canUndo}
								title={file.canUndo ? "Put the file back" : "No undo copy"}
								onclick={() => undoOne(file)}
							>
								Undo
							</button>,
							<button
								type="button"
								className="ai-change-btn keep"
								onclick={() => keepOne(file)}
							>
								Keep
							</button>,
						]
					) : (
						<span className="ai-change-state">
							{file.state === "kept" ? "Kept" : "Undone"}
						</span>
					)}
				</div>
				{$diff}
			</div>
		);
		return $row;
	}

	function keepOne(file) {
		changes.keep(file.url);
		decided();
	}

	function decided() {
		render();
		onDecided();
	}

	function keepAll() {
		for (const file of changes.pending) changes.keep(file.url);
		decided();
	}

	async function undoOne(file, force = false) {
		try {
			const result = await changes.undo(file.url, io, { force });
			if (result.ok) {
				tellAgent(undoneText(file));
			} else if (result.reason === "conflict") {
				if (await confirm("Undo", `${result.message}\n\nUndo anyway?`)) {
					return undoOne(file, true);
				}
			} else if (result.reason !== "done") {
				toast(result.message);
			}
		} catch (error) {
			toast(`Undo failed: ${error?.message || error}`);
		}
		decided();
	}

	async function undoAll() {
		const undone = [];
		const conflicts = [];
		for (const file of changes.pending.filter((item) => item.canUndo)) {
			try {
				const result = await changes.undo(file.url, io);
				if (result.ok) undone.push(file);
				else if (result.reason === "conflict") conflicts.push(file);
			} catch (error) {
				toast(`Undo of ${file.path} failed: ${error?.message || error}`);
			}
		}
		if (
			conflicts.length &&
			(await confirm(
				"Undo",
				`Changed again after the agent: ${conflicts.map((file) => file.path).join(", ")}.\n\nUndo these too?`,
			))
		) {
			for (const file of conflicts) {
				const result = await changes
					.undo(file.url, io, { force: true })
					.catch(() => null);
				if (result?.ok) undone.push(file);
			}
		}
		for (const file of undone) tellAgent(undoneText(file));
		decided();
	}
}

function undoneText(file) {
	if (file.before === null) {
		return `the user undid your change: ${file.path} (a file you created) was removed.`;
	}
	return `the user undid your changes to ${file.path}: it is back to how it was before your task.`;
}

function toggleDiff(file, $diff) {
	$diff.hidden = !$diff.hidden;
	if ($diff.hidden || $diff.childElementCount) return;
	const { hunks, tooLarge } = diffLines(file.before, file.after);
	let shown = 0;
	const $lines = [];
	if (tooLarge) {
		$lines.push(
			<div className="ai-diff-note">
				Too many changes to compare: showing the new file.
			</div>,
		);
	}
	for (const hunk of hunks) {
		if (shown >= MAX_DIFF_LINES) break;
		$lines.push(<div className="ai-diff-hunk">{hunk.header}</div>);
		for (const line of hunk.lines) {
			if (shown++ >= MAX_DIFF_LINES) break;
			const type =
				line.type === "+" ? "add" : line.type === "-" ? "del" : "ctx";
			$lines.push(
				<div className={`ai-diff-line ${type}`}>
					{`${line.type} ${line.text}`}
				</div>,
			);
		}
	}
	if (shown >= MAX_DIFF_LINES) {
		$lines.push(
			<div className="ai-diff-note">
				Diff cut at {MAX_DIFF_LINES} lines. Open the file to see all of it.
			</div>,
		);
	}
	if (!hunks.length) {
		$lines.push(<div className="ai-diff-note">No line changes.</div>);
	}
	$diff.replaceChildren(...$lines);
}
