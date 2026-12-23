import fsOperation from "fileSystem";
import Url from "utils/Url";
import config from "./config";

const LEVELS = ["error", "warn", "info"];
const ENTRIES_WAITING = 1000;
/** The whole file is read and written each time, so it stays small. */
const MAX_LENGTH = 1024 * 1024;
const WRITE_AFTER = 5000;
/** FTP and SFTP addresses carry the password, and bug reports the log. */
const LOGIN = /(\b[a-z][a-z\d+.-]*:\/\/)[^\s/@]+@/gi;

let waiting = [];
let timer = null;
let writing = Promise.resolve();

document.addEventListener("pause", flush);

export default { log, flush };

/**
 * Adds an entry to the app's log file.
 * @param {"error"|"warn"|"info"|"debug"} level "debug" is not kept
 * @param {string|Error} message
 */
function log(level, message) {
	if (level === "debug") return;
	if (!LEVELS.includes(level)) {
		log("error", message ?? level);
		return;
	}
	const text =
		message instanceof Error
			? `${message.name}: ${message.message}\nStack trace: ${message.stack}`
			: `${message}`;
	const time = new Date().toISOString();
	waiting.push(
		`[${time}] [${level.toUpperCase()}] ${text.replace(LOGIN, "$1…@")}`,
	);
	if (waiting.length > ENTRIES_WAITING) waiting.shift();
	timer ??= setTimeout(flush, WRITE_AFTER);
}

/** @returns {Promise<void>} when everything logged so far is in the file */
function flush() {
	clearTimeout(timer);
	timer = null;
	writing = writing.then(write);
	return writing;
}

async function write() {
	if (!waiting.length) return;
	const entries = waiting;
	waiting = [];
	try {
		const name = config.LOG_FILE_NAME;
		const file = fsOperation(Url.join(DATA_STORAGE, name));
		const text = entries.join("\n");
		if (await file.exists()) {
			const before = await file.readFile("utf8");
			await file.writeFile(newest(`${before}\n${text}`));
		} else {
			await fsOperation(DATA_STORAGE).createFile(name, newest(text));
		}
	} catch (error) {
		waiting = [...entries, ...waiting].slice(-ENTRIES_WAITING);
		console.error("The log could not be written", error);
	}
}

function newest(text) {
	if (text.length <= MAX_LENGTH) return text;
	const end = text.slice(-MAX_LENGTH / 2);
	return end.slice(end.indexOf("\n") + 1);
}
