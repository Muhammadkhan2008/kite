import { beforeEach, describe, expect, it, vi } from "vitest";

const fileSystem = vi.hoisted(() => {
	const entries = new Map([
		[
			"/source",
			{
				name: "source",
				isDirectory: true,
				children: ["/source/src", "/source/node_modules"],
			},
		],
		[
			"/source/src",
			{
				name: "src",
				isDirectory: true,
				children: ["/source/src/index.js"],
			},
		],
		[
			"/source/src/index.js",
			{
				name: "index.js",
				isDirectory: false,
				content: "console.log('copied');",
			},
		],
		[
			"/source/node_modules",
			{
				name: "node_modules",
				isDirectory: true,
				children: ["/source/node_modules/package.json"],
			},
		],
		[
			"/source/node_modules/package.json",
			{
				name: "package.json",
				isDirectory: false,
				content: "{}",
			},
		],
	]);

	return {
		entries,
		created: [],
	};
});

vi.mock("fileSystem", () => ({
	default(url) {
		const entry = fileSystem.entries.get(url);

		return {
			async stat() {
				return { ...entry, url };
			},
			async lsDir() {
				return entry.children.map((childUrl) => ({
					...fileSystem.entries.get(childUrl),
					url: childUrl,
				}));
			},
			async readFile() {
				return entry.content;
			},
			async copyTo(target) {
				const createdUrl = `${target}/${entry.name}`;
				fileSystem.created.push({ type: "whole", url: createdUrl });
				return createdUrl;
			},
			async createDirectory(name) {
				const createdUrl = `${url}/${name}`;
				fileSystem.created.push({ type: "directory", url: createdUrl });
				return createdUrl;
			},
			async createFile(name, content) {
				const createdUrl = `${url}/${name}`;
				fileSystem.created.push({ type: "file", url: createdUrl, content });
				return createdUrl;
			},
		};
	},
}));

import copyEntry from "utils/copyEntry";

describe("copyEntry", () => {
	beforeEach(() => {
		fileSystem.created.length = 0;
	});

	it("prunes excluded directory subtrees", async () => {
		const result = await copyEntry("/source", "/target", {
			excludePatterns: ["**/node_modules/**"],
		});

		expect(result).toEqual({
			url: "/target/source",
			copied: 3,
			skipped: 1,
		});
		expect(fileSystem.created).toEqual([
			{ type: "directory", url: "/target/source" },
			{ type: "directory", url: "/target/source/src" },
			{
				type: "file",
				url: "/target/source/src/index.js",
				content: "console.log('copied');",
			},
		]);
	});

	it("copies excluded paths when no patterns are enabled", async () => {
		const result = await copyEntry("/source/node_modules", "/target");

		expect(result.skipped).toBe(0);
		expect(fileSystem.created.map(({ url }) => url)).toEqual([
			"/target/node_modules",
			"/target/node_modules/package.json",
		]);
	});

	it("does not prepare or replace the target for an excluded source", async () => {
		const result = await copyEntry(
			"/source/node_modules/package.json",
			"/target",
			{
				excludePatterns: ["**/node_modules/**"],
			},
		);

		expect(result).toEqual({ url: null, copied: 0, skipped: 1 });
		expect(fileSystem.created).toEqual([]);
	});

	it("goes through a link to a folder once, it may lead back", async () => {
		fileSystem.entries.set("sftp://pc/app", {
			name: "app",
			isDirectory: true,
			children: ["sftp://pc/app/a.js", "sftp://pc/app/itself"],
		});
		fileSystem.entries.set("sftp://pc/app/a.js", { name: "a.js" });
		fileSystem.entries.set("sftp://pc/app/itself", {
			...fileSystem.entries.get("sftp://pc/app"),
			name: "itself",
			isLink: true,
		});
		await copyEntry("sftp://pc/app", "/target");
		expect(fileSystem.created.map(({ url }) => url)).toEqual([
			"/target/app",
			"/target/app/a.js",
			"/target/app/itself",
			"/target/app/itself/a.js",
		]);
	});

	it("lets Android copy files and links of the phone", async () => {
		fileSystem.entries.set("file:///home/app", {
			name: "app",
			isDirectory: true,
			children: [
				"file:///home/app/run.sh",
				"file:///home/app/shared",
				"file:///home/app/node_modules",
			],
		});
		fileSystem.entries.set("file:///home/app/run.sh", { name: "run.sh" });
		fileSystem.entries.set("file:///home/app/shared", {
			name: "shared",
			isDirectory: true,
			isLink: true,
		});
		fileSystem.entries.set("file:///home/app/node_modules", {
			name: "node_modules",
			isDirectory: true,
		});
		await copyEntry("file:///home/app", "file:///copies", {
			excludePatterns: ["**/node_modules/**"],
		});
		expect(fileSystem.created).toEqual([
			{ type: "directory", url: "file:///copies/app" },
			{ type: "whole", url: "file:///copies/app/run.sh" },
			{ type: "whole", url: "file:///copies/app/shared" },
		]);
	});
});
