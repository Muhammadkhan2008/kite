import "./style.scss";
import Page from "components/page";
import confirm from "dialogs/confirm";
import { countPatch, onePart, parsePatch } from "git/patch";
import * as repo from "git/repo";
import actionStack from "lib/actionStack";
import checkFiles from "lib/checkFiles";
import openFile from "lib/openFile";
import Url from "utils/Url";

const MAX_LINES = 2000;

/**
 * The changes of one file, part by part, or of one commit. Parts can be
 * staged, unstaged or discarded on their own.
 * @param {object} options
 * @param {object} options.state the repository, from git/repo overview()
 * @param {import("git/status").GitFile} [options.file]
 * @param {boolean} [options.staged] show what is staged instead of what is not
 * @param {{id: string, title: string}} [options.commit]
 * @param {() => unknown} [options.onChange]
 */
export default function gitDiff({ state, file, staged, commit, onChange }) {
	const { root } = state;
	const page = Page(commit ? commit.title : file.path.split("/").pop());
	const $list = <div className="gd-list"></div>;
	page.body = <main className="main scroll git-diff">{$list}</main>;
	actionStack.push({ id: "git-diff", action: page.hide });
	page.onhide = () => actionStack.remove("git-diff");
	app.append(page);
	load();
	return page;

	async function load() {
		try {
			if (commit) {
				$list.replaceChildren(...plain(await repo.show(root, commit.id)));
				return;
			}
			const patch = parsePatch(await repo.diff(root, file, staged));
			render(patch);
		} catch (error) {
			$list.replaceChildren(<p className="gd-note">{error.message}</p>);
		}
	}

	function render({ head, hunks, binary }) {
		const { added, removed } = countPatch(hunks);
		const url = projectUrl(state, file);
		$list.replaceChildren(
			<div className="gd-head">
				<span className="gd-path">{file.path}</span>
				<span className="gd-add">+{added}</span>
				<span className="gd-del">−{removed}</span>
				{url && file.letter !== "D" && (
					<button
						type="button"
						onclick={() => {
							page.hide();
							openFile(url, { render: true });
						}}
					>
						Open
					</button>
				)}
			</div>,
			...hunks.map((hunk) => part(head, hunk)),
		);
		if (binary) note("This is not a text file, so its changes are not shown.");
		else if (!hunks.length) note("Nothing left to show here.");
	}

	function note(text) {
		$list.append(<p className="gd-note">{text}</p>);
	}

	function part(head, hunk) {
		// A new file has only one part; the list stages or deletes it whole.
		const buttons =
			file.letter === "?"
				? []
				: staged
					? [["Unstage", "unstage"]]
					: [
							["Discard", "discard"],
							["Stage", "stage"],
						];
		return (
			<section className="gd-part">
				<div className="gd-part-head">
					<span>{hunk.header.replace(/^(@@ .*? @@).*/, "$1")}</span>
					{buttons.map(([label, action]) => (
						<button
							type="button"
							onclick={(event) => apply(event.target, head, hunk, action)}
						>
							{label}
						</button>
					))}
				</div>
				<pre className="gd-code">{hunk.lines.slice(0, MAX_LINES).map(row)}</pre>
				{hunk.lines.length > MAX_LINES && (
					<p className="gd-note">
						{hunk.lines.length - MAX_LINES} more lines are not shown.
					</p>
				)}
			</section>
		);
	}

	async function apply($button, head, hunk, action) {
		if (action === "discard") {
			const sure = await confirm(
				"Discard this part",
				"These lines go back to the last staged or committed text. This cannot be undone.",
			);
			if (!sure) return;
		}
		$button.disabled = true;
		try {
			await repo.applyPart(root, onePart(head, hunk), action);
			if (action === "discard") void checkFiles();
		} catch (error) {
			const { default: alert } = await import("dialogs/alert");
			alert("The file changed meanwhile", error.message);
		}
		await load();
		await onChange?.();
	}
}

function row(line) {
	const type = { "+": "add", "-": "del", "\\": "meta" }[line[0]] || "";
	return <div className={`gd-line ${type}`}>{line || " "}</div>;
}

/** `git show` output, coloured, without buttons. */
function plain(text) {
	const lines = text.split("\n");
	const $code = <pre className="gd-code"></pre>;
	let inPatch = false;
	for (const line of lines.slice(0, MAX_LINES)) {
		if (line.startsWith("diff --git")) inPatch = true;
		$code.append(
			inPatch && !/^(\+\+\+|---) /.test(line) ? (
				row(line)
			) : (
				<div className="gd-line">{line || " "}</div>
			),
		);
	}
	const more = lines.length - MAX_LINES;
	return [
		$code,
		more > 0 && <p className="gd-note">{more} more lines are not shown.</p>,
	].filter(Boolean);
}

/** Where the editor finds a repository file, or null outside the project. */
function projectUrl({ prefix, workspace }, file) {
	if (!file.path.startsWith(prefix)) return null;
	return Url.join(workspace.url, file.path.slice(prefix.length));
}
