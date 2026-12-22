import toast from "components/toast";

/** More of them make a request too big for many servers. */
export const MOST = 3;
/** Models look at a picture in about this size, whatever they are sent. */
const SIDE = 1568;
/** The next one is tried when the picture is still too big to send. */
const QUALITIES = [0.82, 0.6, 0.4];
/** Three of them fit in a request to Kite Cloud. */
const MOST_LETTERS = 850_000;
/** Held while the phone's picker is open, or the browser may throw it away. */
let $picker = null;

/** Lets the user pick pictures in the phone's gallery. */
export function pickPictures() {
	return new Promise((resolve) => {
		const $input = <input type="file" accept="image/*" multiple={true} />;
		$picker = $input;
		$input.onchange = () => resolve(readPictures($input.files));
		$input.click();
	});
}

/**
 * @param {Iterable<File>} files
 * @returns {Promise<string[]>} the pictures among them, small enough to send
 */
export async function readPictures(files) {
	const out = [];
	for (const file of [...files].slice(0, MOST)) {
		if (!file.type.startsWith("image/")) continue;
		try {
			out.push(await shrink(file));
		} catch (error) {
			console.error(error);
			toast(`${file.name || "The picture"} could not be read`);
		}
	}
	return out;
}

/** @returns {Promise<string>} a JPEG data URL */
async function shrink(file) {
	const url = URL.createObjectURL(file);
	try {
		const $image = new Image();
		await new Promise((resolve, reject) => {
			$image.onload = resolve;
			$image.onerror = () => reject(new Error(`Not a picture: ${file.type}`));
			$image.src = url;
		});
		const { naturalWidth: width, naturalHeight: height } = $image;
		const scale = Math.min(1, SIDE / Math.max(width, height));
		const $canvas = document.createElement("canvas");
		$canvas.width = Math.max(1, Math.round(width * scale));
		$canvas.height = Math.max(1, Math.round(height * scale));
		const context = $canvas.getContext("2d");
		// JPEG has no transparency: it would turn black.
		context.fillStyle = "#fff";
		context.fillRect(0, 0, $canvas.width, $canvas.height);
		context.drawImage($image, 0, 0, $canvas.width, $canvas.height);
		let picture = "";
		for (const quality of QUALITIES) {
			picture = $canvas.toDataURL("image/jpeg", quality);
			if (picture.length <= MOST_LETTERS) break;
		}
		return picture;
	} finally {
		URL.revokeObjectURL(url);
	}
}
