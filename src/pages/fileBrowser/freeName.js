import fsOperation from "fileSystem";
import Url from "utils/Url";

/**
 * "shop.zip", or "shop 2.zip" when the folder has a "shop.zip" already.
 * @param {string} dir
 * @param {string} name
 * @param {string} [ending]
 */
export default async function freeName(dir, name, ending = "") {
	let free = name + ending;
	for (let i = 2; await fsOperation(Url.join(dir, free)).exists(); i++)
		free = `${name} ${i}${ending}`;
	return free;
}
