import toast from "components/toast";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import * as repo from "git/repo";
import checkFiles from "lib/checkFiles";

/**
 * What the buttons of the source control panel do.
 * @param {object} state the repository the user is looking at
 * @param {() => Promise<void>} refresh
 */
export default function actions(state, refresh) {
	const { root } = state;
	return {
		stage: (files) => then(() => repo.stage(root, files.flatMap(allNames))),
		unstage: (files) => then(() => repo.unstage(root, files.flatMap(allNames))),
		discard,
		undoDiscard,
		resolve,
		commit,
		pull,
		push,
		chooseBranch,
		history,
		abort,
		openDiff: async (file, staged) => {
			const { default: gitDiff } = await import("pages/gitDiff");
			gitDiff({ state, file, staged, onChange: refresh });
		},
	};

	/** Does the work, shows a problem, and reads the repository again. */
	async function then(work) {
		try {
			await work();
			return true;
		} catch (error) {
			alert("Source control", error.message);
			return false;
		} finally {
			await refresh();
		}
	}

	async function discard(files) {
		const names = files.slice(0, 5).map((file) => file.path);
		if (files.length > 5) names.push(`and ${files.length - 5} more`);
		const sure = await confirm(
			"Discard changes",
			`This puts back the last staged or committed text, and deletes new files:\n\n${names.join("\n")}\n\nYou can undo the last discard.`,
		);
		if (!sure) return;
		if (await then(() => repo.discard(root, files))) void checkFiles();
	}

	async function undoDiscard() {
		if (await then(() => repo.undoDiscard(root))) void checkFiles();
	}

	async function resolve(files) {
		const paths = files.map((file) => file.path);
		const open = await repo.unresolved(root, paths).catch(() => []);
		if (open.length) {
			alert(
				"Not resolved yet",
				`These files still have <<<<<<< or >>>>>>> marks:\n\n${open.map((name) => name.replace(/^\.\//, "")).join("\n")}`,
			);
			return;
		}
		await then(() => repo.stage(root, paths));
	}

	async function commit(message) {
		const { staged, changes } = state;
		const work = async () => {
			// With nothing staged, the button says "Commit all".
			if (!staged.length && changes.length) {
				await repo.stage(root, changes.flatMap(allNames));
			}
			await repo.commit(root, message);
		};
		try {
			await work();
		} catch (error) {
			if (error.code !== "identity") {
				await refresh();
				throw error;
			}
			if (!(await askIdentity())) return false;
			await repo.commit(root, message);
		}
		toast("Committed");
		await refresh();
		return true;
	}

	async function askIdentity() {
		const name = await prompt("Your name for commits", "", "text");
		if (!name?.trim()) return false;
		const email = await prompt("Your e-mail for commits", "", "email");
		if (!email?.trim()) return false;
		await repo.setIdentity(root, name.trim(), email.trim());
		return true;
	}

	async function pull() {
		try {
			await repo.pull(root);
			toast("Up to date with the server");
		} catch (error) {
			if (error.code !== "diverged") throw withHelp(error);
			const how = await select("You and the server both have new commits", [
				["merge", "Merge the server's commits"],
				["rebase", "Put my commits on top (rebase)"],
			]);
			if (!how) return;
			await repo.pull(root, how);
		} finally {
			void checkFiles();
			await refresh();
		}
	}

	async function push() {
		try {
			await repo.push(root, state.upstream);
			toast("Pushed");
		} catch (error) {
			throw withHelp(error);
		} finally {
			await refresh();
		}
	}

	async function chooseBranch() {
		const list = await repo.branches(root).catch(() => []);
		const choice = await select(
			"Switch branch",
			[["\n", "New branch…"], ...list.map((name) => [name, name])],
			{ default: state.branch },
		);
		if (!choice || choice === state.branch) return;
		let name = choice;
		if (choice === "\n") {
			name = (await prompt("New branch name", "", "text"))?.trim();
			if (!name) return;
		}
		const ok = await then(() => repo.switchTo(root, name, choice === "\n"));
		if (ok) void checkFiles();
	}

	async function history() {
		const commits = await repo.history(root);
		if (!commits.length) return toast("No commits yet");
		const id = await select(
			"History",
			commits.map((item) => ({
				value: item.id,
				text: item.title,
				subText: `${item.id} · ${item.author} · ${item.when}`,
			})),
		);
		if (!id) return;
		const { default: gitDiff } = await import("pages/gitDiff");
		gitDiff({ state, commit: commits.find((item) => item.id === id) });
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

/** A renamed file is two paths for Git: the old one and the new one. */
function allNames(file) {
	return [file.from, file.path].filter(Boolean);
}

function withHelp(error) {
	const help = {
		"sign-in":
			"The server wants you to sign in. Connect GitHub in Dev Tools (sidebar), then try again.",
		behind: "The server has newer commits. Pull first, then push.",
		"no-remote":
			"This repository has no server yet. Add one in the terminal: git remote add origin <address>",
	}[error.code];
	if (!help) return error;
	return Object.assign(new Error(help), { code: error.code });
}
