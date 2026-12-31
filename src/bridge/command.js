import installApk from "lib/installApk";
import { absolute, locate } from "./places";
import tools from "./tools";

const HELP = `kite controls the Kite editor from a terminal.

  kite .                    open this folder in the file explorer
  kite src/app.js           open a file in the editor
  kite src/app.js:12        open it at line 12
  kite run "npm run dev"    run a command in a new terminal tab
  kite preview 5173         show a page or a local port in Kite's browser
  kite preview game.html    show an HTML file or a folder, without a server
  kite install app.apk      open Android's installer for an app
  kite problems [app.js]    errors in the open files and the preview, or in one file
  kite status               what is open in Kite
  kite connect              give Kite's tools to the coding agents installed here
  kite help                 this help

A file named like a command: kite ./status`;

/**
 * Runs what was typed after `kite`. The first line of the request says where
 * it was typed and if a person did, the others are the words, each with the
 * real path when it is a file (all as base64, so any name works).
 * @param {string} body
 * @param {"inside"|"outside"} caller
 * @returns {Promise<{status: number, body: string}>}
 */
export default async function command(body, caller) {
	const [first = "", ...rest] = String(body || "")
		.split("\n")
		.map((line) => line.trim().split(" "));
	const cwd = decode(first[0]) || "/public";
	const typed = first[1] === "tty";
	const words = rest
		.filter(([word]) => word)
		.map(([word, path]) => ({ word: decode(word), path: decode(path) }));
	const use = (name, args) =>
		tools.find((tool) => tool.name === name).run(args, caller);
	try {
		return { status: 200, body: await act() };
	} catch (error) {
		return { status: 422, body: `kite: ${error?.message || error}` };
	}

	async function act() {
		const [verb, ...others] = words.map(({ word }) => word);
		switch (verb) {
			case "help":
			case "-h":
			case "--help":
				return HELP;
			case "status":
				return use("get_editor_state", {});
			case "problems": {
				const { word, path } = words[1] || {};
				return use("get_problems", {
					path: path || (word && absolute(word, cwd)),
				});
			}
			case "run":
				if (!others.length) throw new Error('Try: kite run "npm run dev"');
				return use("run_in_terminal", {
					command: others.join(" "),
					folder: cwd,
					name: others[0].split(" ")[0],
				});
			case "preview": {
				const { word = ".", path } = words[1] || {};
				const isPort = /^\d+$/.test(word);
				const url = isPort
					? `http://127.0.0.1:${word}`
					: /^https?:\/\//.test(word)
						? word
						: path || absolute(word, cwd);
				const { text } = await use("preview_page", { url, show: true });
				return text;
			}
			case "install": {
				const { word = "", path } = words[1] || {};
				if (!/\.apk$/i.test(word)) throw new Error("Try: kite install app.apk");
				const file = await locate(path || absolute(word, cwd));
				await installApk(file.url);
				return `Android asks now whether to install ${file.name}.`;
			}
			default:
				return openAll();
		}
	}

	async function openAll() {
		const places = words.length ? words : [{ word: ".", path: cwd }];
		const results = [];
		for (const { word, path } of places) {
			const [, name, line, column] = /^(.*?)(?::(\d+))?(?::(\d+))?$/.exec(word);
			const place = path || absolute(name, cwd);
			results.push(
				line
					? await use("open_file", { path: place, line, column })
					: await use("open_folder", { path: place, show: typed }),
			);
		}
		return results.join("\n");
	}
}

function decode(text = "") {
	if (!text || text === "-") return "";
	const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
	return new TextDecoder().decode(bytes);
}
