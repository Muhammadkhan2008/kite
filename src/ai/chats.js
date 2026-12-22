import fsOperation from "fileSystem";
import { privateFolder } from "lib/privateFile";
import Url from "utils/Url";

const FOLDER = "chats";
const INDEX = "index.json";
/** The oldest chats make room for new ones. */
const MOST = 50;

/**
 * @typedef {object} ChatInfo
 * @property {string} id
 * @property {"agent"|"ask"} mode
 * @property {string} title the first question
 * @property {string} [project] URL of the agent's project
 * @property {number} updated
 */

/** @type {ChatInfo[]|null} */
let index = null;
/** One write at a time, in the order they were asked for. */
let queue = Promise.resolve();

/** The user's conversations, in Kite's private folder on the phone. */
export default {
	/** @returns {Promise<ChatInfo[]>} the newest first */
	list: () => inTurn(async () => [...(await readIndex())]),

	/** @returns {Promise<(ChatInfo & {messages: object[]})|null>} */
	read: (id) => inTurn(() => readJson(`${id}.json`)),

	/** @param {ChatInfo & {messages: object[]}} chat as it is now */
	save(chat) {
		const text = JSON.stringify(chat);
		const { id, mode, title, project, updated } = chat;
		return inTurn(async () => {
			const others = (await readIndex()).filter((it) => it.id !== id);
			await write(`${id}.json`, text);
			const all = [{ id, mode, title, project, updated }, ...others];
			index = all.sort((a, b) => b.updated - a.updated).slice(0, MOST);
			await write(INDEX, JSON.stringify(index));
			for (const old of all.slice(MOST)) await erase(old.id);
		});
	},

	remove: (ids) =>
		inTurn(async () => {
			index = (await readIndex()).filter((it) => !ids.includes(it.id));
			await write(INDEX, JSON.stringify(index));
			for (const id of ids) await erase(id);
		}),
};

function inTurn(task) {
	const result = queue.then(task);
	queue = result.catch(() => {});
	return result;
}

async function readIndex() {
	index ??= (await readJson(INDEX)) || (await rebuilt());
	return index;
}

/** The list from the chats themselves, when it was lost or cut off. */
async function rebuilt() {
	const files = await fsOperation(folderUrl())
		.lsDir()
		.catch(() => []);
	const names = files.map((file) => file.name).filter((it) => it !== INDEX);
	const chats = await Promise.all(names.map(readJson));
	return chats
		.filter((chat) => chat?.id && Array.isArray(chat.messages))
		.map(({ id, mode, title, project, updated }) => ({
			id,
			mode,
			title,
			project,
			updated,
		}))
		.sort((a, b) => b.updated - a.updated);
}

async function readJson(name) {
	try {
		return await fsOperation(Url.join(folderUrl(), name)).readFile("json");
	} catch {
		return null;
	}
}

async function write(name, text) {
	const folder = folderUrl();
	if (!(await fsOperation(folder).exists())) {
		await fsOperation(privateFolder()).createDirectory(FOLDER);
	}
	const file = fsOperation(Url.join(folder, name));
	if (await file.exists()) await file.writeFile(text);
	else await fsOperation(folder).createFile(name, text);
}

async function erase(id) {
	const file = fsOperation(Url.join(folderUrl(), `${id}.json`));
	if (await file.exists()) await file.delete();
}

function folderUrl() {
	return Url.join(privateFolder(), FOLDER);
}
