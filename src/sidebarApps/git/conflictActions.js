import Sidebar from "components/sidebar";
import toast from "components/toast";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import select from "dialogs/select";
import * as conflicts from "git/conflicts";
import projectUrl from "git/projectUrl";
import * as repo from "git/repo";
import checkFiles from "lib/checkFiles";
import openFile from "lib/openFile";

const OPEN = "open";
/** In a rebase Git calls the branch below "ours", and my commit "theirs". */
const SIDES = {
	rebase: ["the branch I rebase onto", "my commit"],
	merge: ["this branch", "the branch I merge"],
	"": ["this branch", "the other change"],
};

/**
 * What to do about files that both sides changed.
 * @param {object} state the repository the user is looking at
 * @param {() => Promise<void>} refresh
 * @param {(work: () => unknown) => Promise<boolean>} then does the work, shows
 * a problem, and refreshes
 */
export default function conflictActions(state, refresh, then) {
	const { root } = state;
	return { open, takeSide, resolve, goOn, abort };

	/** Shows the first conflict; the editor has buttons for each of them. */
	async function open(file) {
		const line = await conflicts.firstMark(root, file.path).catch(() => 0);
		if (line) return show(file, line);
		await takeSide([file]);
	}

	async function show(file, line = 1) {
		const url = projectUrl(state, file);
		if (!url) {
			alert("Source control", `${file.path} is outside of the open project.`);
			return;
		}
		Sidebar.hide();
		const cursorPos = { row: line, column: 0 };
		await openFile(url, { render: true, cursorPos });
	}

	/** A lock file or a picture is not worth going through line by line. */
	async function takeSide(files) {
		const [file] = files;
		const [ours, theirs] = SIDES[state.busy];
		const isOne = files.length === 1;
		const canOpen = isOne && file.sides !== "DD";
		const side = await select(
			isOne ? file.path.split("/").pop() : `${files.length} files`,
			[
				canOpen && [OPEN, "Open the file"],
				["ours", label("Current", ours, "ours")],
				["theirs", label("Incoming", theirs, "theirs")],
			].filter(Boolean),
		);
		if (!side) return;
		if (side === OPEN) return show(file);
		await then(() => conflicts.takeSide(root, files, side));
		void checkFiles();

		function label(word, whose, side) {
			const isGone = isOne && !conflicts.hasFile(file, side);
			return `${word}: ${whose}${isGone ? ", deletes the file" : ""}`;
		}
	}

	async function resolve(files) {
		const paths = files.map((file) => file.path);
		const left = await repo.unresolved(root, paths).catch(() => []);
		if (left.length) {
			alert(
				"Not resolved yet",
				`These files still have <<<<<<< or >>>>>>> marks:\n\n${left.map((name) => name.replace(/^\.\//, "")).join("\n")}`,
			);
			return;
		}
		await then(() => repo.stage(root, paths));
	}

	async function goOn() {
		try {
			await conflicts.continueRebase(root);
			toast("The rebase goes on");
		} catch (error) {
			if (error.code !== "conflict") throw error;
			toast("The next commit has conflicts too");
		} finally {
			void checkFiles();
			await refresh();
		}
	}

	async function abort() {
		const sure = await confirm(
			`Abort ${state.busy}`,
			`This goes back to how things were before the ${state.busy}. Fixes you made to the conflicts are lost.`,
		);
		if (!sure) return;
		await then(() => repo.abort(root, state.busy));
		void checkFiles();
	}
}
