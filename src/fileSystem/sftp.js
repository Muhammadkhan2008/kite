import settings from "lib/settings";
import copyEntry from "utils/copyEntry";
import { decode, encode } from "utils/encodings";
import helpers from "utils/helpers";
import loadMimeTypes from "utils/mimeTypes";
import Path from "utils/Path";
import Url from "utils/Url";
import internalFs from "./internalFs";

const MAX_TRY = 4;
const TEST_TIMEOUT = 10000;

/** Ends when nobody uses the connection any more. */
let lastTurn = Promise.resolve();

class SftpClient {
	#path = "/";
	#profileID;
	#origin;
	#isCancelled = false;

	/**
	 * @param {string} profileID of the login the phone keeps
	 */
	constructor(profileID) {
		if (!profileID) throw new Error("A native SFTP profile is required");
		this.#profileID = profileID;
		this.#origin = Url.formate({ protocol: "sftp:", hostname: profileID });
	}

	setPath(path) {
		this.#path = path;
	}

	async lsDir() {
		const mimeType = await loadMimeTypes();
		const list = await this.#call("lsDir", this.#path);
		return list.map((entry) => this.#describe(entry, mimeType));
	}

	async stat() {
		const mimeType = await loadMimeTypes();
		const stat = this.#describe(await this.#call("stat", this.#path), mimeType);
		helpers.defineDeprecatedProperty(
			stat,
			"uri",
			function () {
				return this.url;
			},
			function (val) {
				this.url = val;
			},
		);
		return stat;
	}

	async exists() {
		return (await this.#call("stat", this.#path)).exists;
	}

	readFile() {
		const copy = this.localName;
		return this.#connected(async () => {
			await native("getFile", this.#path, copy);
			return internalFs.readFile(copy);
		});
	}

	/** @param {string|ArrayBuffer} content */
	writeFile(content) {
		return this.#connected(() => this.#upload(this.#path, content));
	}

	/**
	 * @param {string} name
	 * @param {string|ArrayBuffer} content
	 * @returns {Promise<string>} url of the file
	 */
	async createFile(name, content) {
		const path = Path.join(this.#path, name);
		const isText = typeof content === "string";
		await this.#connected(async () => {
			await native("createFile", path, isText ? content : "");
			if (!isText) await this.#upload(path, content);
		});
		return this.#url(path);
	}

	async createDir(name) {
		const path = Path.join(this.#path, name);
		await this.#call("mkdir", path);
		return this.#url(path);
	}

	/** Of a link to a folder only the link goes. */
	async delete() {
		await this.#call("rm", this.#path, true, true);
		return this.#url(this.#path);
	}

	rename(newName) {
		return this.#move(Path.join(Path.dirname(this.#path), newName));
	}

	moveTo(folder) {
		const name = this.#path.split("/").filter(Boolean).pop();
		return this.#move(Path.join(folder, name));
	}

	pwd() {
		return this.#call("pwd");
	}

	connect() {
		return this.#connected(() => {});
	}

	/**
	 * Tries the login once.
	 * @param {string} requestID for cancelConnection
	 * @returns {Promise<string>} the folder the server starts in
	 */
	testConnection(requestID) {
		return inTurn(() => {
			if (this.#isCancelled) throw new Error("Cancelled");
			return native("testProfile", this.#profileID, requestID, TEST_TIMEOUT);
		});
	}

	cancelConnection(requestID) {
		this.#isCancelled = true;
		return native("cancelConnection", requestID);
	}

	get localName() {
		return this.#cacheFile(this.#path);
	}

	#call(action, ...args) {
		return this.#connected(() => native(action, ...args));
	}

	/**
	 * The phone has one connection for all servers. Nobody else may change it
	 * between connecting and the end of the work.
	 */
	#connected(work) {
		return inTurn(async () => {
			if ((await native("isConnected")) !== this.#profileID) {
				await this.#connect();
			}
			return work();
		});
	}

	async #connect() {
		const attempts = settings.value.retryRemoteFsAfterFail ? MAX_TRY : 1;
		for (let attempt = 1; ; attempt++) {
			try {
				await native("connectUsingProfile", this.#profileID);
				return;
			} catch (error) {
				if (error.nonRetryable || attempt === attempts) throw error;
			}
		}
	}

	async #upload(path, content) {
		const copy = this.#cacheFile(path);
		await internalFs.writeFile(copy, content, true, false);
		await native("putFile", path, copy);
	}

	async #move(path) {
		await this.#call("rename", this.#path, path);
		this.#path = path;
		return this.#url(path);
	}

	#describe(entry, mimeType) {
		entry.url = this.#url(entry.url);
		if (entry.isFile) entry.type = mimeType.lookup(entry.name);
		if (entry.linkTarget) entry.linkTarget = this.#url(entry.linkTarget);
		return entry;
	}

	#url(path) {
		return Url.ofServer(this.#origin, path);
	}

	#cacheFile(path) {
		return Url.join(CACHE_STORAGE, `sftp${this.#url(path).hashCode()}`);
	}
}

export default function Sftp(profileID) {
	return new SftpClient(profileID);
}

Sftp.fromUrl = (url) => {
	const { hostname, pathname } = Url.decodeUrl(url);
	if (!hostname?.startsWith("profile-")) {
		throw new Error(
			"Legacy SFTP credentials must be migrated to a native profile",
		);
	}
	const client = Sftp(hostname);
	client.setPath(pathname || "/");
	return createFs(client, url);
};

Sftp.test = (url) => /^sftp:/.test(url);

/**
 * @param {SftpClient} client
 * @param {string} url
 */
function createFs(client, url) {
	return {
		lsDir() {
			return client.lsDir();
		},
		async readFile(encoding) {
			const { data } = await client.readFile();
			return encoding ? decode(data, encoding) : data;
		},
		async writeFile(content, encoding) {
			if (typeof content === "string" && encoding) {
				content = await encode(content, encoding);
			}
			return client.writeFile(content);
		},
		createFile(name, data) {
			return client.createFile(name, data || "");
		},
		createDirectory(name) {
			return client.createDir(name);
		},
		delete() {
			return client.delete();
		},
		async copyTo(dest) {
			return (await copyEntry(url, dest)).url;
		},
		moveTo(dest) {
			return client.moveTo(Url.decodeUrl(dest).pathname);
		},
		renameTo(newname) {
			return client.rename(newname);
		},
		exists() {
			return client.exists();
		},
		stat() {
			return client.stat();
		},
		get localName() {
			return client.localName;
		},
	};
}

function inTurn(work) {
	const result = lastTurn.then(work);
	lastTurn = result.catch(() => {});
	return result;
}

/** Asks the phone. It answers with a text, or with more about the problem. */
function native(action, ...args) {
	return new Promise((resolve, reject) => {
		sftp[action](...args, resolve, (error) => {
			reject(
				Object.assign(
					new Error(error?.message || error),
					typeof error === "object" ? error : {},
				),
			);
		});
	});
}
