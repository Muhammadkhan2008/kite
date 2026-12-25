import cloud from "ai/cloud";
import { WAKING } from "ai/cloudWake";
import aiConfig from "ai/config";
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
import signInCard from "./signInCard";

/**
 * The live Kite Cloud section: maintenance and news, sign-in, the plan, what
 * leaves the phone, today's usage with the reset time, and account controls.
 * The sign-in is there at once, before the server has answered; the account
 * stays reachable while Kite Cloud is paused or the account is blocked.
 * @param {{signIn?: boolean}} [options] signIn: start signing in right away
 * @returns {HTMLElement}
 */
export default function cloudAccount({ signIn = false } = {}) {
	const $body = <div className="cloud-account"></div>;
	let card = signInCard(signedIn);
	/** The last look at the server did not bring everything. */
	let isIncomplete = false;
	window.addEventListener("online", loadAgain);
	void render();
	if (signIn && !cloud.session()) void card.start();
	return $body;

	/** The internet is back while an error is on the page. */
	function loadAgain() {
		if (!$body.isConnected) window.removeEventListener("online", loadAgain);
		else if (isIncomplete) void render();
	}

	async function render() {
		isIncomplete = false;
		const $wait = (
			<p className="cloud-muted" role="status">
				{cloud.session() ? "Loading your account…" : "Checking Kite Cloud…"}
			</p>
		);
		$body.replaceChildren(...signInPart(), $wait);
		const slow = setTimeout(() => {
			$wait.textContent = WAKING;
		}, 4000);
		let status;
		try {
			status = await cloud.status().finally(() => clearTimeout(slow));
		} catch (error) {
			isIncomplete = true;
			$body.replaceChildren(
				...signInPart(),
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
				isIncomplete = true;
			}
		}
		const parts = [...noticeCards(status), ...signInPart()];
		if (account) parts.push(accountCard(account, status.ok));
		else if (cloud.session()) parts.push(problemCard(problem));
		parts.push(
			planCard({ ...status, ...(account || {}), ok: status.ok }),
			boundary(status),
		);
		$body.replaceChildren(...parts);
	}

	/** The same card each time: a sign-in in progress goes on in it. */
	function signInPart() {
		return cloud.session() ? [] : [card.$el];
	}

	function signedIn() {
		card = signInCard(signedIn);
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

	/** @param {boolean} answers whether the server has a model to use */
	function accountCard(account, answers) {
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
				) : answers ? (
					<button type="button" onclick={() => useCloud(true)}>
						Use Kite Cloud for the agent
					</button>
				) : null}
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
		await aiConfig.update({
			provider: on ? "kite-cloud" : aiConfig.ownProvider().id,
		});
		toast(`The agent now uses ${aiConfig.activeProvider().name}`);
		void render();
	}

	async function signOut() {
		await cloud.signOut();
		await leaveCloud();
		void render();
	}

	/** Without an account the agent goes back to the user's own provider. */
	async function leaveCloud() {
		if (!aiConfig.activeProvider().cloud) return;
		await aiConfig.update({ provider: aiConfig.ownProvider().id });
	}

	async function remove() {
		const sure = await confirm(
			"Delete Kite Cloud account",
			"This deletes your Kite Cloud account and its usage list on the server. Your projects on this phone are not touched.",
		);
		if (!sure) return;
		try {
			await cloud.deleteAccount();
			await leaveCloud();
			toast("Kite Cloud account deleted");
		} catch (error) {
			toast(error.message);
		}
		void render();
	}
}
