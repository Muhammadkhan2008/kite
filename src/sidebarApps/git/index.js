import "./style.scss";
import { CONFLICTS } from "agent/tasks";
import { chooseProject, getWorkspace, onProjectChange } from "agent/workspace";
import { openAgent } from "ai/chatPanel";
import runInTerminal from "builtins/terminalRunner";
import Sidebar from "components/sidebar";
import cloneProject from "git/cloneProject";
import * as repo from "git/repo";
import * as alpine from "lib/alpine";
import actions from "./actions";
import fileGroup from "./fileGroup";
import reviewButton from "./reviewButton";
import writeMessage from "./writeMessage";

/** @type {HTMLElement} */
let $container;
let $body;
let $message;
let $commit;
let $write;
/** The last look at the repository; null before the first one. */
let current = null;
/** What is on the screen, to redraw only what is new. */
let drawn = "";
/** The message that Git suggested for the running merge. */
let suggested = "";
let loading = null;
let again = false;

export default [
	"git", // icon
	"source-control", // id
	"Source control", // title
	initApp,
	false, // prepend
	refresh, // onSelected
];

function initApp(el) {
	$container = el;
	$container.classList.add("source-control");
	$body = <div className="sc-body scroll"></div>;
	$message = (
		<textarea
			className="sc-message"
			rows={2}
			placeholder="What did you change?"
			aria-label="Commit message"
			oninput={updateCommitButton}
		></textarea>
	);
	$commit = <button type="button" className="sc-primary" onclick={commit} />;
	$write = writeMessage($message, () => current, updateCommitButton);
	$container.append($body);
	Sidebar.on("show", refreshIfShown);
	onProjectChange(refreshIfShown);
	window.editorManager?.on?.("save-file", refreshIfShown);
}

function refreshIfShown() {
	if ($container.isConnected) refresh();
}

/**
 * Reads the repository again. A call while one runs reads once more after it,
 * because the first one may have looked before the change.
 */
function refresh() {
	if (loading) {
		again = true;
		return loading;
	}
	loading = load().finally(() => {
		loading = null;
		if (!again) return;
		again = false;
		return refresh();
	});
	return loading;
}

async function load() {
	$container.classList.add("loading");
	if (!$body.children.length) notice("Looking at the project…");
	try {
		const workspace = await getWorkspace();
		if (!workspace.terminalPath) {
			return notice(
				`"${workspace.name}" was opened with the Android folder picker or over a network, so Git cannot reach it. Open it from phone storage to use source control.`,
			);
		}
		if (globalThis.Terminal?.isInstalled && !(await Terminal.isInstalled())) {
			return notice(
				"Source control uses Git in the Alpine terminal, which is not set up yet.",
				"Set up the terminal",
				() => alpine.ensureAlpine().then(refresh),
			);
		}
		const state = await repo.overview(workspace.terminalPath);
		if (!state) {
			return notice(
				`"${workspace.name}" is not a Git repository yet.`,
				"Create a repository",
				() => repo.init(workspace.terminalPath).then(refresh),
				<button type="button" className="sc-link" onclick={cloneProject}>
					Clone a repository
				</button>,
			);
		}
		current = { ...state, workspace };
		suggestMessage(state.message);
		render();
	} catch (error) {
		if (error.code === "git-missing") {
			return notice(
				"Git is not installed in the Alpine terminal. It needs about 15 MB.",
				"Install Git",
				() => runInTerminal("apk add git openssh-client", { name: "apk" }),
			);
		}
		if (error.code === "project-missing") {
			return notice(error.message, "Choose project", () => chooseProject());
		}
		notice(error.message || String(error), "Try again", refresh);
	} finally {
		$container.classList.remove("loading");
	}
}

function notice(text, label, onclick, $more) {
	current = null;
	drawn = "";
	$body.replaceChildren(
		<div className="sc-notice">
			<p>{text}</p>
			{label && (
				<button
					type="button"
					className="sc-primary"
					onclick={(event) => busy(event.target, onclick)}
				>
					{label}
				</button>
			)}
			{$more}
		</div>,
	);
}

/**
 * Leaves the buttons in place when nothing is new: a tap that is just being
 * made would be lost with its button.
 */
function render() {
	const look = JSON.stringify([current, unsavedCount()]);
	if (look === drawn) return updateCommitButton();
	drawn = look;
	const isTyping = document.activeElement === $message;
	const { staged, changes, conflicts } = current;
	const act = actions(current, refresh);
	const isRebase = current.busy === "rebase";
	const clean = !staged.length && !changes.length && !conflicts.length;
	$body.replaceChildren(
		...[
			branchBar(act),
			current.busy && busyBar(act),
			unsavedNote(),
			<div className="sc-commit">
				{!isRebase && $message}
				<div className="sc-commit-row">
					{$commit}
					{!isRebase && $write}
				</div>
				{!clean && reviewButton()}
			</div>,
			fileGroup(
				"Conflicts",
				conflicts,
				[
					["compare_arrows", "Take one side", act.conflicts.takeSide],
					["check", "Mark as resolved", act.conflicts.resolve],
				],
				act.conflicts.open,
			),
			fileGroup(
				"Staged",
				staged,
				[["remove", "Unstage", act.unstage]],
				(file) => act.openDiff(file, true),
			),
			fileGroup(
				"Changes",
				changes,
				[
					["undo", "Discard changes", act.discard],
					["add", "Stage", act.stage],
				],
				(file) => act.openDiff(file, false),
			),
			clean && <p className="sc-empty">No changes. Everything is committed.</p>,
			current.discarded && (
				<button type="button" className="sc-link" onclick={act.undoDiscard}>
					Undo the last discard
				</button>
			),
		].filter(Boolean),
	);
	updateCommitButton();
	// It left the page for a moment, and the keyboard would close.
	if (isTyping) $message.focus();
}

function branchBar(act) {
	const { branch, commit: id, ahead, behind, upstream } = current;
	return (
		<div className="sc-bar">
			<button
				type="button"
				className="sc-branch"
				title="Switch branch"
				onclick={act.chooseBranch}
			>
				<span className="icon git"></span>
				<span>{branch || `Detached at ${id}`}</span>
			</button>
			<button
				type="button"
				className="sc-sync"
				title={upstream ? `Pull from ${upstream}` : "This branch is not pushed"}
				disabled={!upstream}
				onclick={(event) => busy(event.currentTarget, act.pull)}
			>
				↓{behind}
			</button>
			<button
				type="button"
				className="sc-sync"
				title={upstream ? `Push to ${upstream}` : "Push this branch"}
				disabled={!id || !branch}
				onclick={(event) => busy(event.currentTarget, act.push)}
			>
				↑{upstream ? ahead : "new"}
			</button>
			<button
				type="button"
				className="icon historyrestore"
				title="History"
				aria-label="History"
				onclick={act.history}
			></button>
			<button
				type="button"
				className="icon replay"
				title="Refresh"
				aria-label="Refresh"
				onclick={refresh}
			></button>
		</div>
	);
}

function busyBar(act) {
	const { busy: work, conflicts } = current;
	const next = work === "rebase" ? "continue" : "commit";
	const help = conflicts.length
		? `Tap a file under Conflicts to choose what stays, mark it as resolved, then ${next}.`
		: `Every conflict is resolved: ${next} to go on.`;
	return (
		<div className="sc-warning">
			<span>{`A ${work} is not finished. ${help}`}</span>
			{conflicts.length > 0 && (
				<button type="button" onclick={() => openAgent(CONFLICTS)}>
					Resolve with agent
				</button>
			)}
			<button type="button" onclick={act.conflicts.abort}>
				{`Abort ${work}`}
			</button>
		</div>
	);
}

/** Leaves alone what the user typed. */
function suggestMessage(message) {
	if (message === suggested) return;
	const typed = $message.value.trim();
	if (!typed || typed === suggested) $message.value = message;
	suggested = message;
}

/** Git reads files from storage, so text that is not saved is not in it. */
function unsavedNote() {
	const count = unsavedCount();
	if (!count) return null;
	return (
		<p className="sc-note">
			{count === 1 ? "1 open file is" : `${count} open files are`} not saved.
			Git sees the last saved text.
		</p>
	);
}

function unsavedCount() {
	const base = current.workspace.url;
	return (window.editorManager?.files || []).filter(
		(file) => file.isUnsaved && file.uri?.startsWith(`${base}/`),
	).length;
}

function updateCommitButton() {
	if (!current) return;
	const { staged, changes, conflicts } = current;
	if (current.busy === "rebase") {
		$commit.textContent = "Continue rebase";
		$commit.disabled = conflicts.length > 0;
		return;
	}
	const count = staged.length || changes.length;
	$commit.textContent = staged.length
		? `Commit ${count} staged ${count === 1 ? "file" : "files"}`
		: `Commit all (${count})`;
	$commit.disabled =
		conflicts.length > 0 ||
		$message.readOnly ||
		!$message.value.trim() ||
		(!count && current.busy !== "merge");
	$write.disabled = !count && !$message.readOnly;
}

async function commit(event) {
	const act = actions(current, refresh);
	const isRebase = current.busy === "rebase";
	const done = await busy(event.target, () =>
		isRebase ? act.conflicts.goOn() : act.commit($message.value.trim()),
	);
	if (done) $message.value = "";
	updateCommitButton();
}

/** Keeps a button from being tapped twice while its work runs. */
async function busy($button, work) {
	$button.disabled = true;
	$container.classList.add("loading");
	try {
		return await work();
	} catch (error) {
		const { default: alert } = await import("dialogs/alert");
		alert("Source control", error.message || String(error));
		return false;
	} finally {
		$button.disabled = false;
		$container.classList.remove("loading");
	}
}
