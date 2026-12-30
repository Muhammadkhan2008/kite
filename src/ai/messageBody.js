import { activeView, copyText, insertAtCursor } from "builtins/editorUtils";
import toast from "components/toast";
import DOMPurify from "dompurify";
import openSite, { isLoopback } from "vm/site";
import vms from "vm/vms";
import renderMarkdown from "./markdown";

/** Drawing Markdown for every word would keep a phone busy. */
const MIN_PAUSE = 80;

/** Shows a message as Markdown, with buttons on its code. */
export default function drawMessage($message, text) {
	$message.replaceChildren(
		...renderMarkdown(text).map((part) =>
			part.type === "html" ? (
				<div
					className="ai-text"
					innerHTML={DOMPurify.sanitize(part.html)}
					onclick={openOwnPage}
				></div>
			) : (
				codeBlock(part)
			),
		),
	);
}

/**
 * Draws a message that is still being written. The longer the drawing takes,
 * the longer it waits for the next one.
 * @param {HTMLElement} $message
 * @param {() => void} onDrawn
 */
export function liveDrawing($message, onDrawn) {
	let latest = "";
	let timer = null;
	let pause = 0;
	return {
		write(text) {
			latest = text;
			timer ??= setTimeout(draw, pause);
		},
		stop: () => clearTimeout(timer),
	};

	function draw() {
		timer = null;
		const started = performance.now();
		drawMessage($message, latest);
		onDrawn();
		pause = Math.max(MIN_PAUSE, 6 * (performance.now() - started));
	}
}

/** "localhost" in the agent's words is the machine it works on. */
function openOwnPage(event) {
	const url = event.target.closest("a")?.href;
	if (!url || !isLoopback(url)) return;
	event.preventDefault();
	event.stopPropagation();
	openSite(vms.active(), url).catch((error) => toast(error.message));
}

/** The name first: a phone cuts a long path at its end. */
function shortPath(file) {
	const folders = file.split("/");
	const name = folders.pop();
	return folders.length ? `${name} · ${folders.join("/")}` : name;
}

function codeBlock({ lang, code, file }) {
	return (
		<div className="ai-code">
			<div className="ai-code-bar">
				<span className="name">{file ? shortPath(file) : lang || "code"}</span>
				<span className="icon copy" onclick={() => copyText(code)}></span>
				<span
					className="icon add"
					title="Insert at cursor"
					onclick={() => {
						const view = activeView();
						if (view) insertAtCursor(view, code);
					}}
				></span>
			</div>
			<pre>{code}</pre>
		</div>
	);
}
