import "./style.scss";
import { EditorView } from "@codemirror/view";
import { failureText } from "ai/agentEvents";
import applyEdit from "ai/applyEdit";
import askForEdit, { editRefusal, firstQuestion } from "ai/askForEdit";
import { openChat } from "ai/chatPanel";
import { openAiSettings } from "ai/composer";
import aiConfig from "ai/config";
import diffView from "ai/diffView";
import editRange from "ai/editRange";
import { activeView, copyText } from "builtins/editorUtils";
import Sidebar from "components/sidebar";
import toast from "components/toast";
import select from "dialogs/select";
import actionStack from "lib/actionStack";
import sheet from "./sheet";

const ID = "inline-edit";

/** Closes the sheet that is open. */
let closeOpen = () => {};

/**
 * Changes code with the user's own words: ask, look at the diff, take it.
 * @param {{instruction?: string, atCursor?: boolean}} [options]
 * instruction: asked at once; atCursor: new code instead of a change
 */
export default function inlineEdit({ instruction, atCursor } = {}) {
	const view = activeView();
	if (!view) return;
	const file = editorManager.activeFile;
	const problem = view.state.readOnly
		? `${file.filename} is read-only`
		: editRefusal(file.filename);
	if (problem) {
		toast(problem);
		if (!aiConfig.isReady() || aiConfig.needsModel()) openAiSettings();
		return;
	}
	closeOpen();
	// On a phone the open chat would lie over the sheet.
	Sidebar.hide();

	const range = editRange(view.state, atCursor);
	const messages = [];
	/** @type {AbortController|null} */
	let controller = null;
	let code = "";
	const ui = sheet({
		title: range.label,
		filename: file.filename,
		onAsk: run,
		onStop: () => controller?.abort(),
		onClose: close,
		onUse: () => use(code),
		onMore: more,
	});
	document.querySelector("#root > main").append(ui.$el);
	actionStack.push({ id: ID, action: close });
	closeOpen = close;
	if (range.text && range.label !== "The whole file") {
		const effects = EditorView.scrollIntoView(range.from, { y: "start" });
		view.dispatch({ effects });
	}
	if (instruction) void run(instruction);
	else ui.focus();

	/** Asks, or asks for a change of what the model wrote before. */
	async function run(words) {
		const question = messages.length
			? `${words}\n\nAnswer again with the complete new version of the part.`
			: firstQuestion({
					filename: file.filename,
					range,
					instruction: words,
				});
		controller = new AbortController();
		const { signal } = controller;
		ui.busy(`Asking ${aiConfig.providerName()}…`);
		try {
			const answer = await askForEdit({
				messages: [...messages, { role: "user", content: question }],
				text: range.text,
				signal,
				onProgress: (lines) => ui.busy(`Writing line ${Math.max(1, lines)}…`),
			});
			if (signal.aborted) return ui.back(words);
			messages.push(
				{ role: "user", content: question },
				{ role: "assistant", content: answer.reply },
			);
			show(answer);
		} catch (error) {
			const isStopped = signal.aborted || error?.name === "AbortError";
			ui.back(words, isStopped ? "" : failureText(error));
		} finally {
			controller = null;
		}
	}

	function show(answer) {
		if (answer.message) return ui.say(answer.message);
		if (answer.code === range.text) return ui.say("Nothing to change here.");
		code = answer.code;
		ui.result(diffView(range.text || null, code));
	}

	function use(text) {
		if (!editorManager.getFile(file.id, "id")) {
			toast(`${file.filename} was closed`);
			return;
		}
		if (editorManager.activeFile !== file) file.makeActive();
		if (!applyEdit(editorManager.editor, range, text)) {
			toast("This code was changed since. Copy the answer, or ask again", 5000);
			return;
		}
		close();
		editorManager.editor.focus();
	}

	async function more() {
		const choice = await select(
			"AI answer",
			[
				["copy", "Copy", "copy"],
				range.text && ["below", "Insert below", "add"],
				["chat", "Open in chat", "chat_bubble"],
			].filter(Boolean),
		);
		if (choice === "copy") copyText(code);
		if (choice === "below") use(`${range.text}\n${code}`);
		if (choice === "chat") {
			close();
			openChat(`\`\`\`\n${code}\n\`\`\``, { send: false, mode: "ask" });
		}
	}

	function close() {
		controller?.abort();
		actionStack.remove(ID);
		ui.$el.remove();
		closeOpen = () => {};
	}
}
