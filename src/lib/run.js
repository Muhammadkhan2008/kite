import fsOperation from "fileSystem";
import { getDocText } from "cm/editorUtils";
import tutorial from "components/tutorial";
import alert from "dialogs/alert";
import mimeType from "mime-types";
import mustache from "mustache";
import browser from "native/browser";
import openMarkdownPreview from "pages/markdownPreview";
import {
	isMarkdownPath,
	renderPlainMarkdown,
} from "pages/markdownPreview/renderer";
import intoHead from "preview/intoHead";
import previewProblems from "preview/problems";
import refusal from "preview/refusal";
import { PROBLEM_ROUTE, reporterTag } from "preview/reporter";
import servedFile from "preview/servedFile";
import helpers from "utils/helpers";
import path from "utils/Path";
import Url from "utils/Url";
import $_console from "views/console.hbs";
import $_markdown from "views/markdown.hbs";
import config from "./config";
import EditorFile from "./editorFile";
import openFolder from "./openFolder";
import realPlace from "./realPlace";
import appSettings from "./settings";

/**@type {Server} */
let webServer;

// An open console may outlive the server instance that created it.
const CONSOLE_THEME_STATE = "__acode_console_theme.json";
/** So many ports after the wanted one are tried when it is taken. */
const PORTS_TO_TRY = 20;

/**
 * Starts the server and run the active file in browser
 * @param {Boolean} isConsole
 * @param {"inapp"|"browser"} target
 * @param {Boolean} runFile
 * @param {EditorFile} [file] file to run, captured when the run was requested
 */
async function run(
	isConsole = false,
	target = appSettings.value.previewMode,
	runFile = false,
	file = editorManager.activeFile,
) {
	/** @type {EditorFile} */
	const activeFile = isConsole ? null : file;

	if (!isConsole) {
		const codeRunner = await import("./codeRunner");
		if (codeRunner.runsInTerminal(activeFile?.filename)) {
			await codeRunner.default(activeFile);
			return;
		}
		if (!runFile && /\.js$/i.test(activeFile?.filename || "")) {
			const target = await codeRunner.chooseJsTarget();
			if (target === "node") await codeRunner.default(activeFile);
			if (target !== "browser") return;
		}
	}

	if (!isConsole && isMarkdownPath(activeFile?.filename)) {
		if (!(await activeFile?.canRun())) return;
		await openMarkdownPreview(activeFile);
		return;
	}

	if (!isConsole && !runFile) {
		const { serverPort, previewPort, previewMode, disableCache, host } =
			appSettings.value;
		if (serverPort !== previewPort) {
			const src = `http://${host}:${previewPort}`;
			if (previewMode === "browser") {
				system.openInBrowser(src);
				return;
			}

			browser.open(src);
			return;
		}
	}

	if (!isConsole && !(await activeFile?.canRun())) return;

	if (!isConsole && !localStorage.__init_runPreview) {
		localStorage.__init_runPreview = true;
		tutorial("run-preview", strings["preview info"]);
	}

	const uuid = helpers.uuid();

	let filename, pathName, extension;
	let port = appSettings.value.serverPort;
	let portsTried = 0;
	let shouldExecuteScript = false;
	const MIMETYPE_HTML = mimeType.lookup("html");
	const CONSOLE_SCRIPT = uuid + "_console.js";
	const CONSOLE_WORKER_SCRIPT = uuid + "_console_worker.js";
	// Keep this route independent of the filename because characters such as
	// "#" and "?" change how browsers parse a URL.
	const EXECUTING_SCRIPT = uuid + "_script.js";
	const CONSOLE_THEME_STYLE = uuid + "_console_theme.css";
	const MARKDOWN_STYLE = uuid + "_md.css";

	if (activeFile) {
		filename = activeFile.filename;
		pathName = activeFile.location;
		extension = Url.extname(filename);

		if (!pathName && activeFile.uri) {
			pathName = Url.dirname(activeFile.uri);
		}
	}

	if (!runFile && filename !== "index.html" && pathName) {
		const folder = openFolder.find(activeFile.uri);

		if (folder) {
			const { url } = folder;
			const fs = fsOperation(Url.join(url, "index.html"));

			try {
				if (await fs.exists()) {
					filename = "index.html";
					extension = "html";
					pathName = url;
					start();
					return;
				}

				next();
				return;
			} catch (err) {
				helpers.error(err);
				return;
			}
		}
	}

	next();

	function next() {
		if (extension === ".js" || isConsole) startConsole();
		else start();
	}

	function startConsole() {
		runConsole();
		start();
	}

	function runConsole() {
		if (!isConsole) shouldExecuteScript = true;
		isConsole = true;
		target = "inapp";
		filename = "console.html";
		pathName = ASSETS_DIRECTORY;
		port = config.CONSOLE_PORT;
	}

	function start() {
		if (target === "browser") {
			system.isPowerSaveMode((res) => {
				if (res) {
					alert(strings.info, strings["powersave mode warning"]);
				} else {
					startServer();
				}
			}, startServer);
		} else {
			startServer();
		}
	}

	function startServer() {
		webServer?.stop();
		webServer = CreateServer(port, openBrowser, onError);
		webServer.setOnRequestHandler(handleRequest);

		function onError(err) {
			if (err === "Server already running") {
				openBrowser();
			} else if (++portsTried < PORTS_TO_TRY) {
				++port;
				start();
			} else {
				helpers.error(err);
			}
		}
	}

	/**
	 * Requests handler
	 * @param {object} req
	 * @param {string} req.requestId
	 * @param {string} req.path
	 */
	function handleRequest(req) {
		const reqId = req.requestId;
		let reqPath = req.path.substring(1);

		if (refusal(req, appSettings.value.host)) {
			error(reqId);
			return;
		}

		if (!reqPath || reqPath.endsWith("/")) {
			reqPath += "index.html";
		}

		const ext = path.extname(reqPath);
		let url = null;
		if (!ext || /^\.html?$/i.test(ext)) {
			previewProblems.pageLoaded(pathName, reqPath);
		}

		switch (reqPath) {
			case PROBLEM_ROUTE:
				if (!isConsole) previewProblems.report(pathName, req.query);
				sendText("", reqId, "text/plain");
				break;

			case CONSOLE_SCRIPT:
				if (
					isConsole ||
					appSettings.value.console === appSettings.CONSOLE_LEGACY
				) {
					url = `${ASSETS_DIRECTORY}/build/console.js`;
				} else {
					url = `${DATA_STORAGE}/eruda.js`;
				}
				sendFileContent(url, reqId, "application/javascript");
				break;

			case CONSOLE_WORKER_SCRIPT:
				url = `${ASSETS_DIRECTORY}/build/consoleWorker.js`;
				sendFileContent(url, reqId, "application/javascript");
				break;

			case CONSOLE_THEME_STYLE:
				sendText(getConsoleThemeSnapshot().css, reqId, "text/css");
				break;

			case CONSOLE_THEME_STATE:
				sendText(
					JSON.stringify(getConsoleThemeSnapshot()),
					reqId,
					"application/json",
				);
				break;

			case EXECUTING_SCRIPT: {
				const text = getDocText(activeFile?.session?.doc);
				sendText(text, reqId, "application/javascript");
				break;
			}

			case MARKDOWN_STYLE:
				url = appSettings.value.markdownStyle;
				if (url) sendFileContent(url, reqId, "text/css");
				else sendText("img {max-width: 100%;}", reqId, "text/css");
				break;

			default:
				sendByExt();
				break;
		}

		async function sendByExt() {
			if (isConsole) {
				if (reqPath === "console.html") {
					sendText(
						mustache.render($_console, {
							CONSOLE_SCRIPT,
							CONSOLE_WORKER_SCRIPT,
							CONSOLE_THEME_STYLE,
							CONSOLE_THEME_STATE,
							EXECUTING_SCRIPT: shouldExecuteScript ? EXECUTING_SCRIPT : null,
							APP_THEME_TYPE: getConsoleThemeSnapshot().type,
						}),
						reqId,
						MIMETYPE_HTML,
					);
					return;
				}

				if (reqPath === "favicon.ico") {
					sendIco(ASSETS_DIRECTORY, reqId);
					return;
				}
			}

			if (activeFile.SAFMode === "single") {
				if (filename === reqPath) {
					sendText(
						getDocText(activeFile.session?.doc),
						reqId,
						mimeType.lookup(filename),
					);
				} else {
					error(reqId);
				}
				return;
			}

			let url = activeFile.uri;
			let file = activeFile.SAFMode === "single" ? activeFile : null;

			if (pathName) {
				url = Url.join(pathName, reqPath);
				file = editorManager.getFile(url, "uri");
			} else if (!activeFile.uri && filename === reqPath) {
				file = activeFile;
			}

			if (!url && !file) {
				error(reqId);
				return;
			}

			if (url && !(await isShown(url))) {
				error(reqId);
				return;
			}

			// Handle extensionless URLs (e.g., "about" -> "about.html" or "about/index.html")
			if (!ext && pathName) {
				// Try exact match first for extensionless files (LICENSE, README, etc.)
				const exactUrl = Url.join(pathName, reqPath);
				if (await fsOperation(exactUrl).exists()) {
					sendFile(exactUrl, reqId);
					return;
				}

				// Try path.html
				const htmlUrl = Url.join(pathName, reqPath + ".html");
				const htmlFile = editorManager.getFile(htmlUrl, "uri");
				if (htmlFile?.loaded && htmlFile.isUnsaved) {
					sendHTML(getDocText(htmlFile.session?.doc), reqId);
					return;
				}
				if (await isPage(htmlUrl)) {
					sendFileContent(htmlUrl, reqId, MIMETYPE_HTML);
					return;
				}

				// Try path/index.html
				const indexUrl = Url.join(pathName, reqPath, "index.html");
				if (await isPage(indexUrl)) {
					sendFileContent(indexUrl, reqId, MIMETYPE_HTML);
					return;
				}

				error(reqId);
				return;
			}

			switch (ext) {
				case ".htm":
				case ".html":
					if (!url || (file && file.loaded && file.isUnsaved)) {
						sendHTML(getDocText(file.session?.doc), reqId);
					} else {
						sendFileContent(url, reqId, MIMETYPE_HTML);
					}
					break;

				case ".md":
					await sendMarkdown(url, file, req);
					break;

				default:
					if (!url || (file && file.loaded && file.isUnsaved)) {
						sendText(
							getDocText(file.session?.doc),
							reqId,
							mimeType.lookup(file.filename),
						);
					} else if (url) {
						if (reqPath === "favicon.ico") {
							sendIco(ASSETS_DIRECTORY, reqId);
						} else {
							sendFile(url, reqId);
						}
					} else {
						error(reqId);
					}
					break;
			}
		}
	}

	async function isPage(url) {
		return (await fsOperation(url).exists()) && isShown(url);
	}

	/** Every app on the phone can ask: a link must not open the user's keys. */
	async function isShown(url) {
		// The user asked for this one.
		if (!pathName || url === activeFile.uri) return true;
		try {
			return !refusal({ path: await realPlace(pathName, url) });
		} catch {
			return false;
		}
	}

	/** A page for the reader, but the text itself for a script that asks. */
	async function sendMarkdown(url, file, { requestId, headers }) {
		let text;
		try {
			text = file?.loaded
				? getDocText(file.session?.doc)
				: await fsOperation(url).readFile(
						appSettings.value.defaultFileEncoding,
					);
		} catch {
			error(requestId);
			return;
		}
		if (!headers?.accept?.includes("text/html")) {
			sendText(text, requestId, "text/markdown");
			return;
		}
		const html = renderPlainMarkdown(text);
		sendText(
			mustache.render($_markdown, { html, filename, MARKDOWN_STYLE }),
			requestId,
			MIMETYPE_HTML,
		);
	}

	function getConsoleThemeSnapshot() {
		return {
			css: document.head.querySelector("style#app-theme")?.textContent || "",
			type: document.body.getAttribute("theme-type") || "dark",
		};
	}

	/**
	 * Sends 404 error
	 * @param {string} id
	 */
	function error(id) {
		webServer?.send(id, {
			status: 404,
			body: "File not found!",
		});
	}

	/**
	 * Sends favicon
	 * @param {string} assets
	 * @param {string} reqId
	 */
	function sendIco(assets, reqId) {
		const ico = Url.join(assets, "favicon.ico");
		sendFile(ico, reqId);
	}

	/**
	 * Sends HTML file
	 * @param {string} text
	 * @param {string} id
	 */
	function sendHTML(text, id) {
		const js =
			`<!-- Injected code, this is not present in original code --><meta name="viewport" content="width=device-width, initial-scale=1.0, interactive-widget=resizes-content" />
    ${reporterTag(uuid)}<script class="${uuid}">window.__consoleWorkerScript = "/${CONSOLE_WORKER_SCRIPT}";</script>
    <script class="${uuid}" src="/${CONSOLE_SCRIPT}" crossorigin="anonymous"></script>
    <script class="${uuid}">
      if(window.eruda){
        eruda.init({
          theme: 'dark'
        });

        ${
					target === "inapp"
						? "eruda._shadowRoot.querySelector('.eruda-entry-btn').style.display = 'none';"
						: ""
				}

        sessionStorage.setItem('__console_available', true);
        document.addEventListener('showconsole', function () {eruda.show()});
        document.addEventListener('hideconsole', function () {eruda.hide()});
      }else if(document.querySelector('c-toggler')){
        ${
					target === "inapp" ||
					(target !== "inapp" && !appSettings.value.showConsoleToggler)
						? "document.querySelector('c-toggler').style.display = 'none';"
						: ""
				}
      }
      setTimeout(function(){
        var scripts = document.querySelectorAll('.${uuid}');
        scripts.forEach(function(el){document.head.removeChild(el)});
      }, 0);
    </script><!-- Injected code, this is not present in original code -->`
				// One line, so errors in the page keep their real line numbers.
				.replace(/\s*\n\s*/g, " ");
		sendText(intoHead(text, js), id);
	}

	/**
	 * Sends file
	 * @param {string} path
	 * @param {string} id
	 * @returns
	 */
	async function sendFile(path, id) {
		try {
			webServer?.send(id, {
				status: 200,
				path: await servedFile(path),
				headers: {
					"Content-Type":
						mimeType.lookup(Url.extname(path)) || "application/octet-stream",
				},
			});
		} catch {
			error(id);
		}
	}

	/**
	 * Sends file content
	 * @param {string} url
	 * @param {string} id
	 * @param {string} mime
	 * @param {(txt: string) => string} processText
	 * @returns
	 */
	async function sendFileContent(url, id, mime, processText) {
		const fs = fsOperation(url);

		if (!(await fs.exists())) {
			error(id);
			return;
		}

		let text = await fs.readFile(appSettings.value.defaultFileEncoding);
		text = processText ? processText(text) : text;
		if (mime === MIMETYPE_HTML) {
			sendHTML(text, id);
		} else {
			sendText(text, id, mime);
		}
	}

	/**
	 * Sends text
	 * @param {string} text
	 * @param {string} id
	 * @param {string} mimeType
	 * @param {(txt: string) => string} processText
	 */
	function sendText(text, id, mimeType, processText) {
		webServer?.send(id, {
			status: 200,
			body: processText ? processText(text) : text,
			headers: {
				// Without it, a page that does not name its letters gets those of
				// Western Europe, and so do its scripts.
				"Content-Type": `${mimeType || MIMETYPE_HTML}; charset=utf-8`,
			},
		});
	}

	/**
	 * Opens the preview in browser
	 */
	function openBrowser() {
		const src = `http://127.0.0.1:${port}/${encodeURIComponent(filename)}`;
		if (target === "browser") {
			system.openInBrowser(src);
			return;
		}

		browser.open(src, isConsole);
	}
}

export default run;
