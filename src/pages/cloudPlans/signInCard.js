import cloud from "ai/cloud";
import { WAKING } from "ai/cloudWake";
import aiConfig from "ai/config";
import { copyText } from "builtins/editorUtils";
import toast from "components/toast";
import signInWords from "./signInWords";

/** After this long the server is asleep, not slow. */
const SLOW = 4000;

/**
 * The sign-in, from the button to the code the user approves in the browser.
 * It does not wait for the server's status: a server that is still starting,
 * or has no model yet, can sign people in.
 * @param {() => void} onSignedIn
 * @returns {{$el: HTMLElement, start: () => Promise<void>}}
 */
export default function signInCard(onSignedIn) {
	const $el = <section className="plan-card" data-card="sign-in"></section>;
	let waiting = null;
	ask();
	return { $el, start };

	/** @param {string} [problem] why the last try did not work */
	function ask(problem) {
		const words = signInWords(cloud.cachedStatus().signIn?.[0]);
		$el.replaceChildren(
			<h2>Sign in to Kite Cloud</h2>,
			<p className="cloud-muted">{words.about}</p>,
			...(problem ? [<p className="cloud-error">{problem}</p>] : []),
			<button type="button" onclick={start}>
				{words.button}
			</button>,
		);
	}

	async function start() {
		if (waiting) return;
		waiting = new AbortController();
		try {
			const code = await askForCode();
			showCode(code);
			const user = await cloud.finishSignIn(code, waiting.signal);
			toast(`Signed in as ${user.login}`);
			if (cloud.cachedStatus().ok && !aiConfig.isReady()) {
				await aiConfig.update({ provider: "kite-cloud" });
			}
			onSignedIn();
		} catch (error) {
			ask(error.name === "AbortError" ? "" : error.message);
		} finally {
			waiting = null;
		}
	}

	async function askForCode() {
		const $button = $el.querySelector("button");
		$button.disabled = true;
		$button.textContent = "Getting your code…";
		const slow = setTimeout(() => {
			$button.before(
				<p className="cloud-muted" role="status">
					{WAKING}
				</p>,
			);
		}, SLOW);
		try {
			return await cloud.startSignIn();
		} finally {
			clearTimeout(slow);
		}
	}

	function showCode({ method, userCode, verificationUri }) {
		const words = signInWords(method);
		$el.replaceChildren(
			<h2>{words.title}</h2>,
			<div className="cloud-code">{userCode}</div>,
			<button
				type="button"
				onclick={() => {
					if (words.copy) copyText(userCode);
					system.openInBrowser(verificationUri);
				}}
			>
				{words.open}
			</button>,
			<p className="cloud-muted">{words.waiting}</p>,
			<button
				type="button"
				className="secondary"
				onclick={() => waiting?.abort()}
			>
				Cancel
			</button>,
		);
	}
}
