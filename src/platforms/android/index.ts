import {
	createTransport,
	type NativeReply,
	type NativeTransport,
} from "../../native/bridge";

export interface AndroidHost {
	exec(
		key: string,
		service: string,
		action: string,
		args: string,
		id: number,
	): boolean | void;
	callback(reply: NativeReply): void;
}

export default function setup(): NativeTransport {
	const key = takeKey();
	const page = Number.parseInt(key, 10);
	const transport = createTransport((...args) =>
		window.Android.exec(key, ...args),
	);
	window.Android.callback = (reply) => {
		// Meant for the page before a reload, which counted its calls the same way.
		if (reply.generation !== undefined && reply.generation < page) return;
		transport.receive(reply);
	};
	return transport;
}

/**
 * AcodeWebViewClient.kt puts the key of the native bridge into the app's own
 * document: the number of this page and a secret. It is taken out so it does
 * not stay readable in the page.
 */
function takeKey() {
	const $meta = document.querySelector<HTMLMetaElement>(
		'meta[name="kite-bridge"]',
	);
	$meta?.remove();
	return $meta?.content || "";
}
