import fsOperation from "fileSystem";
import palette from "components/palette";
import confirm from "dialogs/confirm";
import encodings from "utils/encodings";
import { detectEol } from "utils/eol";
import helpers from "utils/helpers";

export default function changeEncoding() {
	palette(generateHints, reopenWithNewEncoding, strings.encoding);
}

function generateHints() {
	return Object.keys(encodings).map((id) => {
		const encoding = encodings[id];
		const aliases = encoding.aliases.join(", ");
		return {
			value: id,
			text: `<div class="palette-content-encoding">
      <span>${encoding.label}</span>
      <small>${aliases}</small>
    <div>`,
		};
	});
}

export async function reopenWithNewEncoding(encoding) {
	const file = editorManager.activeFile;
	// A file that was never saved has nothing to read again.
	if (file.uri) {
		const message = strings["change encoding"]
			.replace("{file}", () => file.filename)
			.replace("{encoding}", encoding);
		if (!(await confirm(strings.warning, message))) return;
		try {
			await readAgain(file, encoding);
		} catch (error) {
			helpers.error(error);
			return;
		}
	}
	file.encoding = encoding;
	editorManager.onupdate("encoding");
	editorManager.emit("update", "encoding");
}

async function readAgain(file, encoding) {
	const { editor } = editorManager;
	const fs = fsOperation(file.uri);
	const mtime = helpers.getStatMtime(await fs.stat());
	const text = await fs.readFile(encoding);
	const cursorPosition = editor.getCursorPosition();

	file.markChanged = false;
	try {
		file.session.setValue(text);
		file.markLoaded({ mtime, eol: detectEol(text) });
	} finally {
		file.markChanged = true;
	}
	editor.moveCursorToPosition(cursorPosition);
	await file.flushCacheWrite();
}
