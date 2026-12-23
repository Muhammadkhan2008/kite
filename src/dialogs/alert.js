import DOMPurify from "dompurify";
import actionStack from "lib/actionStack";
import restoreTheme from "lib/restoreTheme";

let nextAlertId = 0;

/**
 * Alert dialog
 * @param {string} titleText Title text
 * @param {string} message Alert message
 * @param {function():void} [onhide] Callback function
 */
function alert(titleText, message, onhide) {
	const actionId = `alert-${++nextAlertId}`;
	let closed = false;
	if (!message && titleText) {
		message = titleText;
		titleText = "";
	}

	const regex = /(https?:\/\/[^\s]+)/g;
	if (regex.test(message)) {
		message = message.replace(regex, function (url) {
			return `<a href='${url}'>${url}</a>`;
		});
	}

	// HTML has its own line breaks; plain text would lose them.
	if (!/<(?!\/?a\b)/.test(message)) message = message.replaceAll("\n", "<br>");

	const titleSpan = tag("strong", {
		className: "title",
		textContent: titleText,
	});
	const messageSpan = tag("span", {
		className: "message scroll",
		innerHTML: DOMPurify.sanitize(message),
	});
	const okBtn = tag("button", {
		textContent: strings.ok,
		onclick: close,
	});
	const alertDiv = tag("div", {
		className: "prompt alert",
		children: [
			titleSpan,
			messageSpan,
			tag("div", {
				className: "button-container",
				child: okBtn,
			}),
		],
	});
	const mask = tag("span", {
		className: "mask",
		onclick: close,
	});

	actionStack.push({
		id: actionId,
		action: close,
	});

	app.append(alertDiv, mask);
	restoreTheme(true);

	function close() {
		if (closed) return;
		closed = true;
		actionStack.remove(actionId);
		alertDiv.classList.add("hide");
		restoreTheme();
		setTimeout(() => {
			alertDiv.remove();
			mask.remove();
		}, 300);
		onhide?.();
	}
}

export default alert;
