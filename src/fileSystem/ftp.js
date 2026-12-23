import ftpLogins from "lib/ftpLogins";
import settings from "lib/settings";
import copyEntry from "utils/copyEntry";
import { decode, encode } from "utils/encodings";
import helpers from "utils/helpers";
import loadMimeTypes from "utils/mimeTypes";
import Path from "utils/Path";
import Url from "utils/Url";
import internalFs from "./internalFs";

const MAX_TRY = 4;

class FtpClient {
	#path = "/";
	#host;
	#username;
	#password;
	#port;
	#security;
	#mode;
	#conId;
	#stat;
	#origin;

	constructor(host, username, password, port, security, mode) {
		if (!host) {
			throw new Error("host is required");
		}
		this.#host = host;
		this.#username = username || "";
		this.#password = password || "";
		this.#port = Number(port) || 21;
		this.#security = security || "ftp";
		this.#mode = mode || "passive";

		this.#origin = Url.formate({
			protocol: "ftp:",
			hostname: this.#host,
			password: this.#password,
			username: this.#username,
			port: this.#port,
			query: {
				security: this.#security,
				mode: this.#mode,
			},
		});
	}

	async connect() {
		const attempts = settings.value.retryRemoteFsAfterFail ? MAX_TRY : 1;
		for (let attempt = 1; ; attempt++) {
			try {
				this.#conId = await native(
					"connect",
					this.#host,
					this.#port,
					this.#username || "anonymous",
					this.#password,
					{ securityType: this.#security, connectionMode: this.#mode },
				);
				return;
			} catch (error) {
				if (error.nonRetryable || attempt === attempts) throw error;
			}
		}
	}

	setPath(val) {
		this.#path = val;
	}

	/** For an address without one: the files' addresses stay without it too. */
	setPassword(password) {
		this.#password = password;
	}

	async listDir() {
		const mimeType = await loadMimeTypes();
		const list = await this.#call("listDirectory", this.#path);
		return list.map((entry) => {
			entry.url = Url.ofServer(this.#origin, entry.url);
			if (entry.isFile) entry.type = mimeType.lookup(entry.name);
			return entry;
		});
	}

	async readFile() {
		await this.#call("downloadFile", this.#path, this.localName);
		return internalFs.readFile(this.localName);
	}

	/**
	 * @param {string|ArrayBuffer} content
	 * @returns {Promise<string>} url of the file
	 */
	writeFile(content = "") {
		return this.#upload(this.#path, content);
	}

	createFile(name, content = "") {
		return this.#upload(Path.join(this.#path, name), content);
	}

	async createDir(name) {
		const path = Path.join(this.#path, name);
		await this.#call("createDirectory", path);
		return Url.ofServer(this.#origin, path);
	}

	async delete() {
		const { isDirectory } = await this.stat();
		const action = isDirectory ? "deleteDirectory" : "deleteFile";
		await this.#call(action, this.#path);
		return Url.ofServer(this.#origin, this.#path);
	}

	rename(newName) {
		return this.#move(Path.join(Path.dirname(this.#path), newName));
	}

	moveTo(folder) {
		const name = this.#path.split("/").filter(Boolean).pop();
		return this.#move(Path.join(folder, name));
	}

	exists() {
		return this.#call("exists", this.#path);
	}

	async stat() {
		if (this.#stat) return this.#stat;
		const mimeType = await loadMimeTypes();
		const stat = await this.#call("getStat", this.#path);
		stat.url = Url.ofServer(this.#origin, this.#path);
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
		if (stat.isFile) stat.type = mimeType.lookup(stat.name);
		this.#stat = stat;
		return stat;
	}

	getWorkingDirectory() {
		return this.#call("getWorkingDirectory");
	}

	get localName() {
		return this.#cacheFile(this.#path);
	}

	async #upload(path, content) {
		const cacheFile = this.#cacheFile(path);
		await internalFs.writeFile(cacheFile, content, true, false);
		await this.#call("uploadFile", cacheFile, path);
		return Url.ofServer(this.#origin, path);
	}

	async #move(path) {
		await this.#call("rename", this.#path, path);
		this.#path = path;
		return Url.ofServer(this.#origin, path);
	}

	#cacheFile(path) {
		return Url.join(
			CACHE_STORAGE,
			`ftp${Url.ofServer(this.#origin, path).hashCode()}`,
		);
	}

	async #call(action, ...args) {
		if (!this.#conId || !(await native("isConnected", this.#conId))) {
			await this.connect();
		}
		return native(action, this.#conId, ...args);
	}
}

export default function Ftp(host, username, password, port, security, mode) {
	return new FtpClient(host, username, password, port, security, mode);
}

Ftp.fromUrl = (url) => {
	const { username, password, hostname, pathname, port, query } =
		Url.decodeUrl(url);
	const { security, mode } = query;
	const client = Ftp(hostname, username, password, port, security, mode);
	client.setPath(pathname);
	if (!password) client.setPassword(ftpLogins.passwordOf(url));

	return createFs(client, url);
};

Ftp.test = (url) => /^ftp:/.test(url);

/**
 * Create a fs like interface for the ftp client
 * @param {FtpClient} client
 * @param {string} url
 */
function createFs(client, url) {
	return {
		lsDir() {
			return client.listDir();
		},
		async readFile(encoding) {
			const { data } = await client.readFile();
			if (encoding) {
				return decode(data, encoding);
			}
			return data;
		},
		async writeFile(content, encoding) {
			if (typeof content === "string" && encoding) {
				content = await encode(content, encoding);
			}

			return client.writeFile(content);
		},
		createFile(name, data = "") {
			return client.createFile(name, data);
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

/** Asks the phone. It answers with a text, or with {message, nonRetryable}. */
function native(action, ...args) {
	return new Promise((resolve, reject) => {
		ftp[action](...args, resolve, (error) => {
			const { nonRetryable } = error || {};
			reject(
				Object.assign(new Error(error?.message || error), { nonRetryable }),
			);
		});
	});
}
