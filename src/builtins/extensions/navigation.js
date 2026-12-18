import { activeView, gotoLine, insertAtCursor } from "builtins/editorUtils";
import toast from "components/toast";
import prompt from "dialogs/prompt";
import select from "dialogs/select";

const BOOKMARKS_STORAGE = "builtin.bookmarks";

export const todoTree = {
	id: "todo-tree",
	name: "TODO Tree",
	description:
		"List TODO, FIXME, HACK, NOTE and BUG comments in the file and jump to them.",
	icon: "check_circle_outline",
	category: "Navigation",
	activate(ctx) {
		ctx.addCommand({
			name: "todo-list",
			description: "Show TODOs in file",
			requiresView: false,
			async exec() {
				const view = activeView();
				if (!view) return;
				const items = [];
				const doc = view.state.doc;
				for (let number = 1; number <= doc.lines; number++) {
					const text = doc.line(number).text;
					const match = /\b(TODO|FIXME|HACK|NOTE|BUG|XXX)\b[:\s]*(.*)/.exec(
						text,
					);
					if (match) {
						items.push([
							number,
							`${match[1]} · L${number}: ${match[2].slice(0, 60)}`,
						]);
					}
				}
				if (!items.length) return toast("No TODOs found 🎉");
				const line = await select(`TODOs (${items.length})`, items);
				if (line) gotoLine(view, Number(line));
			},
		});
	},
};

export const bookmarks = {
	id: "bookmarks",
	name: "Bookmarks",
	description: "Bookmark lines in any file and jump back to them later.",
	icon: "label",
	category: "Navigation",
	activate(ctx) {
		ctx.addCommands([
			{
				name: "bookmark-toggle",
				description: "Bookmark: Toggle current line",
				requiresView: false,
				exec() {
					const view = activeView();
					if (!view) return;
					const file = editorManager.activeFile;
					const key = file.uri || file.id;
					const line = view.state.doc.lineAt(view.state.selection.main.head);
					const all = readBookmarks();
					const index = all.findIndex(
						(item) => item.key === key && item.line === line.number,
					);
					if (index >= 0) {
						all.splice(index, 1);
						toast("Bookmark removed");
					} else {
						all.push({
							key,
							name: file.filename,
							line: line.number,
							preview: line.text.trim().slice(0, 50),
						});
						toast(`Bookmarked line ${line.number}`);
					}
					localStorage.setItem(BOOKMARKS_STORAGE, JSON.stringify(all));
				},
			},
			{
				name: "bookmark-list",
				description: "Bookmark: List",
				requiresView: false,
				async exec() {
					const all = readBookmarks();
					if (!all.length) return toast("No bookmarks yet");
					const index = await select(
						"Bookmarks",
						all.map((item, position) => [
							String(position),
							`${item.name}:${item.line} — ${item.preview}`,
						]),
					);
					if (index === undefined) return;
					const bookmark = all[Number(index)];
					const file = editorManager.files.find(
						(item) => (item.uri || item.id) === bookmark.key,
					);
					if (!file) return toast("Open that file first");
					file.makeActive();
					setTimeout(() => gotoLine(editorManager.editor, bookmark.line), 50);
				},
			},
			{
				name: "bookmark-clear",
				description: "Bookmark: Clear all",
				requiresView: false,
				exec() {
					localStorage.removeItem(BOOKMARKS_STORAGE);
					toast("Bookmarks cleared");
				},
			},
		]);
	},
};

export const markdownToc = {
	id: "markdown-toc",
	name: "Markdown TOC",
	description: "Generate a linked table of contents from Markdown headings.",
	icon: "markdown",
	category: "Navigation",
	activate(ctx) {
		ctx.addCommand({
			name: "markdown-toc",
			description: "Markdown: Insert table of contents",
			requiresView: false,
			exec() {
				const view = activeView();
				if (!view) return;
				let inFence = false;
				const toc = [];
				for (const line of view.state.doc.toString().split("\n")) {
					if (/^\s*```/.test(line)) inFence = !inFence;
					const match = !inFence && /^(#{1,6})\s+(.+)$/.exec(line);
					if (!match) continue;
					const title = match[2].trim();
					const slug = title
						.toLowerCase()
						.replace(/[^\p{L}\p{N}\s-]/gu, "")
						.replace(/\s+/g, "-");
					toc.push(`${"  ".repeat(match[1].length - 1)}- [${title}](#${slug})`);
				}
				if (!toc.length) return toast("No headings found");
				insertAtCursor(view, `${toc.join("\n")}\n`);
			},
		});
	},
};

export const regexTools = {
	id: "regex-tools",
	name: "Regex Tester",
	description:
		"Test a regular expression against the file, count matches and jump to them.",
	icon: "text-search",
	category: "Navigation",
	activate(ctx) {
		ctx.addCommand({
			name: "regex-test",
			description: "Regex: Test against file",
			requiresView: false,
			async exec() {
				const view = activeView();
				if (!view) return;
				const source = await prompt(
					"Regular expression (flags after last /)",
					"/TODO/gi",
					"text",
				);
				if (!source) return;
				let regex;
				try {
					const literal = /^\/(.*)\/([a-z]*)$/s.exec(source);
					regex = literal
						? new RegExp(
								literal[1],
								literal[2].includes("g") ? literal[2] : `${literal[2]}g`,
							)
						: new RegExp(source, "g");
				} catch (error) {
					return toast(error.message);
				}
				const doc = view.state.doc;
				const matches = [...doc.toString().matchAll(regex)].slice(0, 500);
				if (!matches.length) return toast("No matches");
				const choice = await select(
					`${matches.length} match(es)`,
					matches.map((match, index) => [
						String(index),
						`L${doc.lineAt(match.index).number}: ${match[0].slice(0, 60)}`,
					]),
				);
				if (choice === undefined) return;
				const match = matches[Number(choice)];
				view.dispatch({
					selection: {
						anchor: match.index,
						head: match.index + match[0].length,
					},
					scrollIntoView: true,
				});
				view.focus();
			},
		});
	},
};

function readBookmarks() {
	try {
		return JSON.parse(localStorage.getItem(BOOKMARKS_STORAGE) || "[]");
	} catch {
		return [];
	}
}
