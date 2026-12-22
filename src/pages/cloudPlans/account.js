import cloud from "ai/cloud";
import { WAKING } from "ai/cloudWake";
import aiConfig from "ai/config";
import { copyText } from "builtins/editorUtils";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import {
	boundary,
	meter,
	noticeCards,
	planCard,
	recentRequests,
} from "./cards";
import { formatTokens, localTime } from "./format";
import signInWords from "./signInWords";

/**
 * The live Kite Cloud section: maintenance and news, the plan, what leaves
 * the phone, sign-in with a code the user approves in the browser, today's
 * usage with the reset time, and account controls. The account stays
 * reachable while Kite Cloud is paused or the account is blocked.
 * @returns {HTMLElement}
 */
export default function cloudAccount() {
	const $body = <div className="cloud-account"></div>;
	let signIn = null;
	void render();
	return $body;

	async function render() {
		const $wait = <p className="cloud-muted">Loading Kite Cloud…</p>;
		$body.replaceChildren($wait);
		const slow = setTimeout(() => {
			$wait.textContent = WAKING;
		}, 4000);
		let status;
		try {
			status = await cloud.status().finally(() => clearTimeout(slow));
		} catch (error) {
			$body.replaceChildren(
				<section className="plan-card">
					<p className="cloud-error">{error.message}</p>
					<button type="button" className="secondary" onclick={render}>
						Try again
					</button>
				</section>,
			);
			return;
		}
		let account = null;
		let problem = null;
		if (cloud.session()) {
			try {
				account = await cloud.me();
			} catch (error) {
				problem = error;
			}
		}
		const parts = [
			...noticeCards(status),
			planCard({ ...status, ...(account || {}), ok: status.ok }),
		];
		if (account) parts.push(accountCard(account));
		else if (cloud.session()) parts.push(problemCard(problem));
		else if (status.ok || status.maintenance) parts.push(signInCard());
		parts.push(boundary(status));
		$body.replaceChildren(...parts);
	}

	function signInCard() {
		const words = signInWords(cloud.cachedStatus().signIn?.[0]);
		return (
			<section className="plan-card" data-card="sign-in">
				<h2>Sign in</h2>
				<p className="cloud-muted">{words.about}</p>
				<button type="button" onclick={startSignIn}>
					{words.button}
				</button>
			</section>
		);
	}

	async function startSignIn() {
		let start;
		try {
			start = await cloud.startSignIn();
		} catch (error) {
			toast(error.message);
			return;
		}
		signIn = new AbortController();
		const words = signInWords(start.method);
		$body.querySelector("[data-card=sign-in]")?.replaceWith(
			<section className="plan-card" data-card="sign-in">
				<h2>{words.title}</h2>
				<div className="cloud-code">{start.userCode}</div>
				<button
					type="button"
					onclick={() => {
						if (words.copy) copyText(start.userCode);
						system.openInBrowser(start.verificationUri);
					}}
				>
					{words.open}
				</button>
				<p className="cloud-muted">{words.waiting}</p>
				<button
					type="button"
					className="secondary"
					onclick={() => signIn?.abort()}
				>
					Cancel
				</button>
			</section>,
		);
		try {
			const user = await cloud.finishSignIn(start, signIn.signal);
			toast(`Signed in as ${user.login}`);
			if (!aiConfig.activeProvider().cloud && !aiConfig.isReady()) {
				await aiConfig.update({ provider: "kite-cloud" });
			}
		} catch (error) {
			if (error.name !== "AbortError") toast(error.message);
		}
		void render();
	}

	/** Signed in, but the server refuses (blocked) or did not answer. */
	function problemCard(error) {
		return (
			<section className="plan-card">
				<h2>{cloud.session().login}</h2>
				<p className="cloud-error">{error.message}</p>
				<div className="cloud-actions">
					{error.code === "kite_blocked" ? null : (
						<button type="button" className="secondary" onclick={render}>
							Try again
						</button>
					)}
					{accountButtons()}
				</div>
			</section>
		);
	}

	function accountCard(account) {
		const usage = account.usage;
		const using = aiConfig.activeProvider().cloud;
		return (
			<section className="plan-card">
				<div className="plan-top">
					<h2>{account.user.login}</h2>
					<span className="plan-badge ok">{account.plan.name}</span>
				</div>
				{meter("Requests today", usage.requests, usage.limitRequests)}
				{meter("Tokens today", usage.tokens, usage.limitTokens, formatTokens)}
				<p className="cloud-muted">
					Resets at {localTime(new Date(usage.resetAt))}
				</p>
				{using ? (
					<p className="cloud-using">
						<span className="icon check"></span> The agent uses Kite Cloud
					</p>
				) : (
					<button type="button" onclick={() => useCloud(true)}>
						Use Kite Cloud for the agent
					</button>
				)}
				{using && account.models.length > 1 ? (
					<button type="button" className="secondary" onclick={changeModel}>
						Model: {aiConfig.activeModel()} · change
					</button>
				) : null}
				{recentRequests(account.recent)}
				<div className="cloud-actions">
					{using && (
						<button
							type="button"
							className="secondary"
							onclick={() => useCloud(false)}
						>
							Use my own key instead
						</button>
					)}
					{accountButtons()}
				</div>
			</section>
		);
	}

	function accountButtons() {
		return [
			<button type="button" className="secondary" onclick={signOut}>
				Sign out
			</button>,
			<button type="button" className="secondary danger" onclick={remove}>
				Delete account and data
			</button>,
		];
	}

	async function changeModel() {
		const { pickModel } = await import("settings/aiSettings");
		if (await pickModel()) void render();
	}

	async function useCloud(on) {
		await aiConfig.update({ provider: on ? "kite-cloud" : "openai" });
		toast(
			on
				? "The agent now uses Kite Cloud"
				: "Pick your provider in AI settings",
		);
		void render();
	}

	async function signOut() {
		await cloud.signOut();
		void render();
	}

	async function remove() {
		const sure = await confirm(
			"Delete Kite Cloud account",
			"This deletes your Kite Cloud account and its usage list on the server. Your projects on this phone are not touched.",
		);
		if (!sure) return;
		try {
			await cloud.deleteAccount();
			if (aiConfig.activeProvider().cloud) {
				await aiConfig.update({ provider: "openai" });
			}
			toast("Kite Cloud account deleted");
		} catch (error) {
			toast(error.message);
		}
		void render();
	}
}
