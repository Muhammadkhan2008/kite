import {
	createTransport,
	type NativeReply,
	type NativeTransport,
} from "../../native/bridge";

export interface AndroidHost {
	exec(
		secret: string,
		service: string,
		action: string,
		args: string,
		id: number,
	): boolean | void;
	callback(reply: NativeReply): void;
}

export default function setup(): NativeTransport {
	const secret = takeSecret();
	const transport = createTransport((...args) =>
		window.Android.exec(secret, ...args),
	);
	window.Android.callback = transport.receive;
	return transport;
}

/**
 * AcodeWebViewClient.kt puts the secret of the native bridge into the app's own
 * document. It is taken out so it does not stay readable in the page.
 */
function takeSecret() {
	const $meta = document.querySelector<HTMLMetaElement>(
		'meta[name="kite-bridge"]',
	);
	$meta?.remove();
	return $meta?.content || "";
}
