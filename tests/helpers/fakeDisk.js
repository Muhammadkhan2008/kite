import { vi } from "vitest";

/**
 * A storage in memory that behaves like the phone's: a rename replaces what has
 * the name already, a copy or a move does not, and a full phone leaves half a
 * file behind.
 */
export default function fakeDisk() {
	const entries = new Map();
	const disk = {
		entries,
		full: false,
		fs: vi.fn((url) => ({
			exists: async () => entries.has(url),
			stat: async () => ({ name: nameOf(url), isDirectory: isDirectory(url) }),
			readFile: async () => entries.get(url),
			lsDir: async () =>
				[...entries.keys()]
					.filter((it) => dirOf(it) === withoutSlash(url))
					.map((it) => ({
						url: it,
						name: nameOf(it),
						isDirectory: isDirectory(it),
					})),
			createFile: async (name, data) => {
				const made = `${withoutSlash(url)}/${name}`;
				entries.set(made, disk.full ? data.slice(0, 2) : data);
				if (disk.full) throw new Error("No space left");
				return made;
			},
			writeFile: async (data) => {
				if (disk.full) throw new Error("No space left");
				entries.set(url, data);
			},
			createDirectory: async (name) => {
				const made = `${withoutSlash(url)}/${name}`;
				entries.set(made, null);
				return made;
			},
			delete: async () => {
				for (const it of inside(url)) entries.delete(it);
			},
			renameTo: async (name) => move(url, `${dirOf(url)}/${name}`),
			copyTo: async (dir) => {
				const made = place(url, dir);
				if (disk.full) {
					entries.set(made, "ha");
					throw new Error("No space left");
				}
				for (const it of inside(url))
					entries.set(made + it.slice(url.length), entries.get(it));
				return made;
			},
			moveTo: async (dir) => move(url, place(url, dir)),
		})),
	};
	return disk;

	function isDirectory(url) {
		if (!entries.has(url)) throw new Error(`${url} is not there`);
		return entries.get(url) === null;
	}

	function inside(url) {
		return [...entries.keys()].filter(
			(it) => it === url || it.startsWith(`${url}/`),
		);
	}

	function move(from, to) {
		for (const it of inside(from)) {
			entries.set(to + it.slice(from.length), entries.get(it));
			entries.delete(it);
		}
		return to;
	}

	function place(url, dir) {
		const made = `${dir}/${nameOf(url)}`;
		if (entries.has(made)) throw new Error("File exists");
		return made;
	}
}

function withoutSlash(url) {
	return url.replace(/\/$/, "");
}

function nameOf(url) {
	return url.split("/").pop();
}

function dirOf(url) {
	return url.slice(0, url.lastIndexOf("/"));
}
