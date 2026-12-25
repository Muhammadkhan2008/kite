import "./style.scss";
import { focusEditorIfEditable } from "cm/editorReadOnly";
import Page from "components/page";
import actionStack from "lib/actionStack";
import EditorFile from "lib/editorFile";
import fileProblems, { normalizeIndex } from "lib/fileProblems";
import inPreview from "preview/problems";
import helpers from "utils/helpers";
import fixButton from "./fixButton";
import previewProblems from "./previewProblems";

const ORDER = ["error", "warning", "info"];
/** A generated file can have tens of thousands, which nobody reads. */
const MOST_ROWS = 200;

export default function Problems() {
	const $page = Page(strings["problems"]);
	/**@type {EditorFile[]} */
	const files = editorManager.files;
	const preview = previewProblems(() => $page.hide());
	const $none = (
		<p className="no-problems">No problems in the open files or the preview.</p>
	);
	const $content = (
		<div id="problems">
			{$none}
			{preview.$el}
		</div>
	);

	files.forEach((file) => {
		if (file.type !== "editor") return;
		const annotations = fileProblems(file).sort(
			(a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type),
		);
		if (!annotations.length) return;
		const more = annotations.length - MOST_ROWS;

		const title = `${file.name} (${annotations.length})`;
		$content.append(
			<details open="true" className="single-file">
				<summary>{title}</summary>
				{fixButton(file, annotations, () => $page.hide())}
				<div className="problems">
					{annotations.slice(0, MOST_ROWS).map((annotation) => {
						const { type, text, row, column } = annotation;
						const icon = getIconForType(type);

						return (
							<div
								className="problem"
								data-action="goto"
								data-file-id={file.id}
								annotation={annotation}
							>
								<span className={`icon ${icon}`}></span>
								<span data-type={type} className="problem-message">
									{text}
								</span>
								<span className="problem-line">
									{row + 1}:{column + 1}
								</span>
							</div>
						);
					})}
					{more > 0 && <p className="more-problems">and {more} more</p>}
				</div>
			</details>,
		);
	});

	const unwatch = inPreview.onChange(showNone);
	showNone();
	$content.addEventListener("click", clickHandler);
	$page.body = $content;
	app.append($page);
	helpers.showAd();

	$page.onhide = function () {
		preview.stop();
		unwatch();
		actionStack.remove("problems");
	};

	actionStack.push({
		id: "problems",
		action: $page.hide,
	});

	function showNone() {
		$none.hidden = !!$content.querySelector(".single-file");
	}

	/**
	 * Click handler for problems page
	 * @param {MouseEvent} e
	 */
	function clickHandler(e) {
		const $target = e.target.closest("[data-action='goto']");
		if (!$target) return;
		const { action } = $target.dataset;

		if (action === "goto") {
			const { fileId } = $target.dataset;
			const annotation = $target.annotation;
			if (!annotation) return;
			const row = normalizeIndex(annotation.row);
			const column = normalizeIndex(annotation.column);

			editorManager.switchFile(fileId);
			editorManager.editor.gotoLine(row + 1, column);
			$page.hide();

			setTimeout(() => {
				focusEditorIfEditable(editorManager.editor);
			}, 100);
		}
	}

	function getIconForType(type) {
		switch (type) {
			case "error":
				return "cancel";
			case "warning":
				return "warningreport_problem";
			default:
				return "info";
		}
	}
}
