import fsOperation from "fileSystem";
import helpers from "utils/helpers";
import Url from "utils/Url";
import fonts from "./fonts";

/** Letters that would end the name inside the CSS of the font. */
const NOT_IN_CSS = /['"\\{}<>;]/g;

/** Fonts the user added from a file. */
export default {
	NAME: /^(?=.*\S)[^'"\\{}<>;]+$/,
	suggestName,
	save,
	css,
	removeFile,
};

/** @param {string} fileName */
function suggestName(fileName) {
	return fileName
		.replace(/\.(ttf|otf|woff2?)$/i, "")
		.replace(NOT_IN_CSS, "")
		.trim();
}

/**
 * Copies the font into Kite.
 * @param {string} url
 * @returns {Promise<string>} the address of the copy
 */
async function save(url) {
	const data = await fsOperation(url).readFile();
	if (!(await fsOperation(folder()).exists())) {
		await fsOperation(DATA_STORAGE).createDirectory("fonts");
	}
	// Made from the name, two names in Urdu became the same file.
	return fsOperation(folder()).createFile(`font-${Date.now()}.ttf`, data);
}

/**
 * @param {string} name
 * @param {string} fileUrl
 */
async function css(name, fileUrl) {
	return `@font-face {
  font-family: '${name}';
  src: url(${await helpers.toInternalUri(fileUrl)});
  font-weight: normal;
  font-style: normal;
}`;
}

/**
 * Deletes the file behind a font, unless another font still uses it.
 * @param {string} fontCss the CSS of the font that was removed
 */
async function removeFile(fontCss) {
	const file = /\/fonts\/([^/)"']+)["']?\)/.exec(fontCss)?.[1];
	if (!file) return;
	const usedBy = (name) => fonts.get(name).includes(`/fonts/${file}`);
	if (fonts.getNames().some(usedBy)) return;
	const fs = fsOperation(Url.join(folder(), decodeURIComponent(file)));
	if (await fs.exists()) await fs.delete();
}

function folder() {
	return Url.join(DATA_STORAGE, "fonts");
}
