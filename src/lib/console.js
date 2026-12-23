import "core-js/stable";
import "html-tag-js/dist/polyfill";
import "./polyfill";
import { parse } from "acorn";
import { VariableVirtualList } from "components/virtualList";
import css from "styles/console.m.scss";
import loadPolyFill from "utils/polyfill";
import { applyStyle, formatMessage, preview, tableOf } from "./consoleFormat";
import ConsoleExecutor, {
	applyConsoleViewport,
	executeConsoleCommand,
	executeConsoleScript,
	resolveConsoleExecutionContext,
} from "./consoleRuntime";

(function () {
	loadPolyFill.apply(window);

	let consoleVisible = false;
	let isFocused = false;
	let isExecuting = false;
	let viewportFrame = null;
	let viewportObserver = null;
	let themeSyncTimer = null;
	let themeSyncPending = false;
	let themeSignature = null;
	const isStandaloneConsole = sessionStorage.getItem("__mode") === "console";
	const themeEndpoint = document.querySelector(
		'meta[name="acode-console-theme-endpoint"]',
	)?.content;
	const startupScriptUrl = document.querySelector(
		'meta[name="acode-console-executing-script"]',
	)?.content;
	const originalConsole = console;
	const $input = tag("textarea", {
		id: "__c-input",
		attr: {
			rows: "1",
			placeholder: "Run JavaScript…",
			"aria-label": "JavaScript console input",
			spellcheck: "false",
			autocomplete: "off",
			autocapitalize: "off",
		},
		oninput: resizeInput,
		onfocus() {
			isFocused = true;
			virtualMessages.scrollToBottom();
		},
		onblur() {
			setTimeout(() => {
				isFocused = false;
			}, 0);
		},
	});
	const $stopExecution = tag("button", {
		className: "__c-action __c-action-danger",
		textContent: "Stop",
		attr: {
			type: "button",
			"aria-label": "Stop JavaScript execution",
		},
		onclick() {
			executor.cancel();
		},
	});
	$stopExecution.hidden = true;
	const $executionContext = tag("select", {
		className: "__c-context",
		attr: {
			"aria-label": "JavaScript execution context",
			title: "Choose isolated Worker execution or live page access",
		},
		children: [
			tag("option", {
				textContent: "Worker",
				attr: { value: "worker" },
			}),
			tag("option", {
				textContent: "Page (unsafe)",
				attr: { value: "page" },
			}),
		],
		onchange() {
			if (this.value !== "page") return;
			log(
				"warn",
				{},
				"Page mode can access window and document, but it runs on the preview thread and cannot stop infinite code.",
			);
		},
	});
	const $output = tag("c-output", {
		attr: {
			role: "region",
			"aria-label": "JavaScript console",
		},
	});
	const $inputContainer = tag("c-input", {
		children: [
			$input,
			tag("c-input-actions", {
				children: [
					...(isStandaloneConsole ? [] : [$executionContext]),
					$stopExecution,
				],
			}),
		],
	});
	const virtualMessages = new VariableVirtualList($output, {
		footer: $inputContainer,
	});
	const $toggler = tag("c-toggler", {
		style: {
			transform: `translate(2px, ${innerHeight / 2}px)`,
		},
		onclick() {
			consoleVisible = !consoleVisible;
			if (consoleVisible) {
				showConsole();
			} else {
				hideConsole();
			}
		},
		ontouchstart() {
			document.addEventListener("touchmove", touchmove, {
				passive: false,
			});

			document.ontouchend = function (e) {
				document.removeEventListener("touchmove", touchmove, {
					passive: "false",
				});
				document.ontouchend = null;
			};
		},
	});
	const $console = tag("c-console", {
		child: $output,
		attr: {
			role: "dialog",
			"aria-label": "JavaScript console",
		},
		onclick(e) {
			const el = e.target.closest?.("[action]") || e.target;
			const action = el.getAttribute("action");

			switch (action) {
				case "use code":
					const value = el.getAttribute("data-code");

					$input.value = value;
					$input.focus();
					break;

				default:
					break;
			}
		},
	});
	if (isStandaloneConsole) {
		$console.setAttribute("standalone", "");
		document.documentElement.setAttribute("console-only", "");
		startThemeSync();
		window.addEventListener("pagehide", stopThemeSync, {
			once: true,
		});
	}
	const counter = Object.create(null);
	const timers = new Map();
	let groupLevel = 0;
	const executor = new ConsoleExecutor({
		workerUrl: window.__consoleWorkerScript || "build/consoleWorker.js",
		onConsole(message) {
			if (message.action) {
				window.console[message.action](...(message.args ?? []));
				return;
			}
			log(message.level, {}, ...message.args);
		},
	});

	if (!tag.get("c-console")) {
		const $style = tag("style");
		$style.textContent = css;
		document.head.append($style);
		window.addEventListener("error", onError);
		window.addEventListener("unhandledrejection", onRejection);
		assignCustomConsole();

		if (isStandaloneConsole) {
			showConsole();
			void runStartupScript();
			return;
		}

		tag.get("html").append($toggler);
		sessionStorage.setItem("__console_available", true);
		document.addEventListener("showconsole", showConsole);
		document.addEventListener("hideconsole", hideConsole);
	}

	function startThemeSync() {
		if (!themeEndpoint || themeSyncTimer !== null) return;
		void syncTheme();
		themeSyncTimer = setInterval(syncTheme, 1000);
	}

	function stopThemeSync() {
		if (themeSyncTimer === null) return;
		clearInterval(themeSyncTimer);
		themeSyncTimer = null;
	}

	async function runStartupScript() {
		if (!startupScriptUrl) return;

		setExecutionState(true);
		const result = await executeConsoleScript({
			scriptUrl: startupScriptUrl,
			workerExecutor: executor,
		});
		setExecutionState(false);

		if (result?.type === "error") {
			log("error", getStack(new Error()), result.value);
		}
	}

	async function syncTheme() {
		if (themeSyncPending) return;
		themeSyncPending = true;

		try {
			const response = await fetch(themeEndpoint, { cache: "no-store" });
			if (!response.ok) return;
			const snapshot = await response.json();
			if (typeof snapshot.css !== "string") return;

			const signature = JSON.stringify([snapshot.type, snapshot.css]);
			if (signature === themeSignature) return;

			let $theme = document.getElementById("console-live-theme");
			if (!$theme) {
				$theme = tag("style", { id: "console-live-theme" });
				document.head.append($theme);
			}
			$theme.textContent = snapshot.css;
			document.documentElement.setAttribute(
				"theme-type",
				snapshot.type === "light" ? "light" : "dark",
			);
			themeSignature = signature;
		} catch {
			// Keep the last valid theme if the local endpoint is briefly unavailable.
		} finally {
			themeSyncPending = false;
		}
	}

	function touchmove(e) {
		e.preventDefault();
		$toggler.style.transform = "translate("
			.concat(e.touches[0].clientX - 20, "px, ")
			.concat(e.touches[0].clientY - 20, "px)");
	}

	function assignCustomConsole() {
		window.console = {
			assert(condition, ...args) {
				originalConsole.assert(condition, ...args);
				if (condition) return;
				const [text, ...rest] = args;
				const message =
					typeof text === "string"
						? [`Assertion failed: ${text}`, ...rest]
						: ["Assertion failed", ...args];
				log("error", getStack(new Error()), ...message);
			},
			clear() {
				clearConsole();
			},
			count(hash = "default") {
				originalConsole.count(hash);
				if (!counter[hash]) {
					counter[hash] = 1;
				} else {
					++counter[hash];
				}
				log("log", getStack(new Error()), `${hash}: ${counter[hash]}`);
			},
			countReset(hash = "default") {
				originalConsole.countReset(hash);
				delete counter[hash];
			},
			debug(...args) {
				originalConsole.debug(...args);
				log("log", getStack(new Error()), ...args);
			},
			dir(...args) {
				originalConsole.dir(...args);
				log("log", getStack(new Error()), ...args);
			},
			dirxml(...args) {
				originalConsole.dirxml(...args);
				log("log", getStack(new Error()), ...args);
			},
			error(...args) {
				originalConsole.error(...args);
				log("error", getStack(new Error()), ...args);
			},
			group(...args) {
				originalConsole.group(...args);
				log("log", getStack(new Error()), ...args);
				groupLevel++;
			},
			groupCollapsed(...args) {
				originalConsole.groupCollapsed(...args);
				log("log", getStack(new Error()), ...args);
				groupLevel++;
			},
			groupEnd() {
				originalConsole.groupEnd();
				if (groupLevel) groupLevel--;
			},
			info(...args) {
				originalConsole.info(...args);
				log("info", getStack(new Error()), ...args);
			},
			log(...args) {
				originalConsole.log(...args);
				log("log", getStack(new Error()), ...args);
			},
			table(...args) {
				originalConsole.table(...args);
				log("table", getStack(new Error()), ...args);
			},
			time(label = "default") {
				originalConsole.time(label);
				timers.set(String(label), performance.now());
			},
			timeEnd(label = "default") {
				originalConsole.timeEnd(label);
				logTime(String(label), getStack(new Error()));
				timers.delete(String(label));
			},
			timeLog(label = "default", ...args) {
				originalConsole.timeLog(label, ...args);
				logTime(String(label), getStack(new Error()), ...args);
			},
			trace(...args) {
				originalConsole.trace(...args);
				log("trace", getStack(new Error()), ...args);
			},
			warn(...args) {
				originalConsole.warn(...args);
				log("warn", getStack(new Error()), ...args);
			},
		};
		// A page may call what is missing here, such as timeStamp or profile.
		Object.setPrototypeOf(window.console, originalConsole);
	}

	/** Browsers warn about an unknown label. An error would stop the page. */
	function logTime(label, stack, ...args) {
		if (!timers.has(label)) {
			log("warn", stack, `Timer "${label}" does not exist`);
			return;
		}
		const time = performance.now() - timers.get(label);
		log("log", stack, `${label}: ${time.toFixed(2)} ms`, ...args);
	}

	function showConsole() {
		tag.get("html").append($console);
		$input.addEventListener("keydown", onCodeInput);
		if (!isStandaloneConsole) {
			bindViewportListeners();
			updateConsoleViewport();
		}
		virtualMessages.invalidate();
	}

	function hideConsole() {
		$console.remove();
		$input.removeEventListener("keydown", onCodeInput);
		unbindViewportListeners();
	}

	function bindViewportListeners() {
		window.addEventListener("resize", updateConsoleViewport);
		window.visualViewport?.addEventListener("resize", updateConsoleViewport);
		window.visualViewport?.addEventListener("scroll", updateConsoleViewport);
		if (typeof ResizeObserver === "function") {
			viewportObserver = new ResizeObserver(updateConsoleViewport);
			viewportObserver.observe(document.documentElement);
		}
	}

	function unbindViewportListeners() {
		window.removeEventListener("resize", updateConsoleViewport);
		window.visualViewport?.removeEventListener("resize", updateConsoleViewport);
		window.visualViewport?.removeEventListener("scroll", updateConsoleViewport);
		viewportObserver?.disconnect();
		viewportObserver = null;
		if (viewportFrame !== null) cancelAnimationFrame(viewportFrame);
		viewportFrame = null;
	}

	function updateConsoleViewport() {
		if (viewportFrame !== null) cancelAnimationFrame(viewportFrame);
		viewportFrame = requestAnimationFrame(() => {
			viewportFrame = null;
			applyConsoleViewport($console);
			virtualMessages.invalidate();
		});
	}

	function onCodeInput(e) {
		isFocused = true;
		if (e.key !== "Enter" || e.shiftKey) return;

		const code = $input.value.trim();
		if (!code || isIncomplete(code)) return;

		e.preventDefault();
		e.stopPropagation();
		e.stopImmediatePropagation();
		runInputCode();
	}

	/** True when the code only lacks its end, such as a closing bracket. */
	function isIncomplete(code) {
		try {
			parse(code, acornOptions);
			return false;
		} catch (error) {
			return error.raisedAt >= code.length;
		}
	}

	async function runInputCode() {
		const code = $input.value.trim();
		if (!code) return;
		if (isExecuting) {
			log("warn", {}, "Another console command is still running.");
			return;
		}

		log("code", {}, code);
		$input.value = "";
		resizeInput();
		setExecutionState(true);
		const res = await executeCommand(code);
		setExecutionState(false);

		if (res.type === "error") {
			log("error", getStack(new Error()), res.value);
		} else {
			log("log", getStack(new Error()), res.value);
		}
		$input.focus();
	}

	function setExecutionState(running) {
		isExecuting = running;
		$console.toggleAttribute("running", running);
		$stopExecution.hidden = !running || $executionContext.value !== "worker";
		$input.disabled = running;
		$executionContext.disabled = running;
	}

	function resizeInput() {
		$input.style.height = "0px";
		$input.style.height = `${Math.min(120, Math.max(38, $input.scrollHeight))}px`;
	}

	function clearConsole() {
		originalConsole.clear();
		virtualMessages.clear();
		groupLevel = 0;
		if (isFocused) $input.focus();
	}

	function getBody(obj, ...keys) {
		if (obj instanceof Promise && !("[[PromiseStatus]]" in obj))
			obj = getPromiseStatus(obj);

		let value = objValue(obj, ...keys);
		const $group = tag("c-group");
		const $toggler = tag("c-type", {
			attr: {
				type: "body-toggler",
			},
			textContent:
				typeof value === "function" ? signature(value) : preview(value),
		});

		if (value) {
			$toggler.onclick = function () {
				if (this.classList.contains("__show-data")) {
					this.classList.remove("__show-data");
					$group.textContent = null;
					return;
				}

				this.classList.toggle("__show-data");

				const possibleKeys = [];

				for (let key in value) {
					possibleKeys.push(key);
				}

				possibleKeys.push(
					...[
						...Object.keys(value),
						...Object.getOwnPropertyNames(value),
						...Object.keys(value["__proto__"] || {}),
					],
				);

				if (value["__proto__"]) possibleKeys.push("__proto__");
				if (value["prototype"]) possibleKeys.push("prototype");

				[...new Set(possibleKeys)].forEach((key) =>
					$group.append(appendProperties(obj, ...keys, key)),
				);
			};
		}

		return [$toggler, $group];
	}

	function appendProperties(obj, ...keys) {
		const key = keys.pop();
		const value = objValue(obj, ...keys);
		const getter = Object.prototype.__lookupGetter__.call(value, key);
		const $key = tag("c-key", {
			textContent: key + ":",
		});
		let $val;

		if (getter) {
			$val = tag("c-span", {
				style: {
					textDecoration: "underline",
					color: "#39f",
					margin: "0 10px",
				},
				textContent: `...`,
				onclick() {
					let $val;
					try {
						$val = getVal(value[key]);
					} catch (error) {
						$val = getElement("undefined");
						$val.textContent = preview(error);
					}
					this.parentElement.replaceChild($val, this);
				},
			});
		} else {
			$val = getVal(value[key]);
		}

		return tag("c-line", {
			children: [$key, $val],
		});

		function getVal(val) {
			const type = typeof val;
			const $val = getElement(type);
			if (type === "object" && val !== null) {
				$val.append(...getBody(obj, ...keys, key));
			} else {
				$val.textContent = type === "function" ? signature(val) : preview(val);
			}
			return $val;
		}
	}

	function objValue(obj, ...keys) {
		return keys.reduce((acc, key) => acc[key], obj);
	}

	function getPromiseStatus(obj) {
		let status = "pending";
		let value;
		let result = obj.then(
			(val) => {
				status = "resolved";
				value = val;
			},
			(val) => {
				status = "rejected";
				value = val;
			},
		);

		Object.defineProperties(result, {
			"[[PromiseStatus]]": {
				get: () => status,
			},
			"[[PromiseValue]]": {
				get: () => value,
			},
		});

		return result;
	}

	function getElement(type) {
		return tag("c-text", {
			className: `__c-${type}`,
		});
	}

	/** @type {import("acorn").Options} */
	const acornOptions = {
		ecmaVersion: "latest",
	};

	/** What a function is called with: ƒ add(a, b = 2) */
	function signature(value) {
		try {
			const source = `(${value})`;
			const { params } = parse(source, acornOptions).body[0].expression;
			const list = params.map(({ start, end }) => source.slice(start, end));
			return preview(value).replace("()", () => `(${list.join(", ")})`);
		} catch {
			// Classes, methods and functions of the browser itself.
			return preview(value);
		}
	}

	/**
	 * Prints to the console.
	 * @param {'log'|'error'|'warn'|'code'|'trace'|'table'} mode
	 * @param {{stack: string, location: string}} options
	 * @param  {...any} args
	 */
	function log(mode, options, ...args) {
		let location = options.location || "console";
		const $messages = tag("c-message", {
			attr: {
				"log-level": mode,
			},
		});

		if (!args.length) return;
		$messages.style.paddingLeft = groupLevel ? `${7 + groupLevel * 14}px` : "";

		if (mode === "table") {
			$messages.setAttribute("log-level", "log");
			const rows = tableOf(args[0]);
			if (rows) $messages.append(getTable(rows));
		}

		const { parts, rest } = formatMessage(args);
		if (parts.length) {
			const $msg = getElement("string");
			$msg.classList.add("no-quotes");
			for (const part of parts) $msg.append(getPart(part));
			$messages.append($msg);
		}

		for (const arg of rest) {
			let $msg;
			if (mode === "code") {
				$msg = tag("c-code");
				$msg.textContent = arg;
				$msg.setAttribute("data-code", arg);
				$msg.setAttribute("action", "use code");
			} else {
				$msg = getElement(arg === null ? "undefined" : typeof arg);
				if (arg !== null && /object|function/.test(typeof arg)) {
					$msg.append(...getBody(arg));
				} else {
					$msg.textContent = preview(arg);
				}
			}
			$messages.append($msg);
		}

		if (location) {
			const $stack = tag("c-stack");
			$stack.innerHTML = `<c-date>${new Date().toLocaleString()}</c-date><c-trace>${location}</c-trace>`;
			$messages.appendChild($stack);
		}

		virtualMessages.append($messages);
	}

	function getPart({ text, style, value }) {
		if (text === undefined) {
			if (value === null || typeof value !== "object") return preview(value);
			return tag("c-span", { children: getBody(value) });
		}
		const $part = tag("c-span", { textContent: text });
		if (style) applyStyle($part, style);
		return $part;
	}

	function getTable(rows) {
		return tag("c-table", {
			children: rows.map((cells) =>
				tag("c-row", {
					children: cells.map((textContent) => tag("c-cell", { textContent })),
				}),
			),
		});
	}

	/**
	 * Gets the stack trace of the current call
	 * @param {Error} error
	 * @returns
	 */
	function getStack(error, skip = false) {
		// A page can throw anything, also a text.
		const stack = String(error?.stack ?? "").split("\n");
		if (!skip) stack.splice(1, 1);
		let regExecRes = /<([^>]*)>:(\d+):(\d+)/.exec(stack[1]) || [];
		if (!regExecRes.length) {
			const errorInfo = stack[1]?.split("/").pop();
			regExecRes = /(.+?):(\d+):(\d+)/.exec(errorInfo) || [];
		}
		let src = "";
		const location = regExecRes[1];
		const lineno = regExecRes[2];
		const colno = regExecRes[3];

		if (location && lineno) {
			src = escapeHTML(`${location} ${lineno}${colno ? ":" + colno : ""}`);
		} else {
			const res = /\((.*)\)/.exec(stack[1]);
			src = res && res[1] ? res[1] : "";
		}
		const index = src.indexOf(")");
		src = src
			.split("/")
			.pop()
			.substring(0, index < 0 ? undefined : index);
		if (src.length > 50) src = "..." + src.substring(src.length - 50);

		return {
			location: src,
			stack: stack.join("\n"),
		};
	}

	function executeCommand(code) {
		return executeConsoleCommand({
			context: resolveConsoleExecutionContext(
				isStandaloneConsole,
				$executionContext.value,
			),
			code,
			workerExecutor: executor,
			pageExecutor: execute,
		});
	}

	function execute(code) {
		let res = null;
		try {
			const parsed = parse(code, acornOptions).body;
			res = execParsedCode(parsed);
		} catch (e) {
			res = execParsedCode([]);
		}

		return res;

		function execParsedCode(parsed) {
			let extra = "";
			parsed.map((st) => {
				if (st.type === "VariableDeclaration") {
					if (["const", "let"].indexOf(st.kind) < 0) return;

					const exCode = code.substring(st.start, st.end) + ";";
					extra += exCode;
				}
			});

			if (extra) {
				const script = tag("script");
				script.textContent = extra;
				document.body.appendChild(script);
				document.body.removeChild(script);
				return exec(code);
			} else {
				return exec(code);
			}
		}

		function exec(code) {
			let res = null;
			try {
				res = { type: "result", value: window.eval(code) };
			} catch (error) {
				res = { type: "error", value: error };
			}

			return res;
		}
	}

	function onError({ error, message, filename, lineno, colno }) {
		if (error?.stack) {
			log("error", getStack(error, true), error);
			return;
		}
		// Of a script from another site only the message is known.
		const location = escapeHTML(
			`${filename?.split("/").pop()} ${lineno}:${colno}`,
		);
		log("error", filename ? { location } : {}, message);
	}

	function onRejection({ reason }) {
		log("error", getStack(reason, true), "Uncaught (in promise)", reason);
	}

	function escapeHTML(str) {
		if (typeof str !== "string") return str;
		return tag("textarea", {
			textContent: str,
		}).innerHTML;
	}
})();
