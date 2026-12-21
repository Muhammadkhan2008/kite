import cloud from "ai/cloud";
import aiConfig from "ai/config";
import { copyText } from "builtins/editorUtils";
import toast from "components/toast";
import confirm from "dialogs/confirm";

/**
 * The live Kite Cloud section: what leaves the phone, sign-in with a code
 * the user approves in the browser, today's usage with the reset time, and
 * account controls.
 * @returns {HTMLElement}
 */
export default function cloudAccount() {
	const $body = <div className="cloud-account"></div>;
	let signIn = null;
	void render();
	return $body;

	async function render() {
		$body.replaceChildren(<p className="cloud-muted">Loading Kite Cloud…</p>);
		let status;
		try {
			status = await cloud.status();
		} catch (error) {
			$body.replaceChildren(
				<p className="cloud-error">{error.message}</p>,
				<button type="button" onclick={render}>
					Try again
				</button>,
			);
			return;
		}
		if (!status.ok) {
			$body.replaceChildren(
				<p className="cloud-error">
					Kite Cloud is being set up and cannot take requests yet.
				</p>,
			);
			return;
		}
		const parts = [planCard(status), boundary(status)];
		if (cloud.session()) parts.push(await accountCard(status));
		else parts.push(signInCard());
		$body.replaceChildren(...parts);
	}

	function planCard(status) {
		const plan = status.plan;
		return (
			<section className="plan-card highlight">
				<div className="plan-top">
					<h2>Kite Cloud · {plan.name}</h2>
					<span className="plan-badge ok">Available</span>
				</div>
				<ul>
					<li>
						<span className="icon check"></span>No API key needed
					</li>
					<li>
						<span className="icon check"></span>
						{(status.models?.length || 0) > 1
							? `Models: ${status.models.map((model) => model.id).join(", ")}`
							: `Model: ${status.model}`}
					</li>
					<li>
						<span className="icon check"></span>
						{plan.dailyRequests} requests and {formatTokens(plan.dailyTokens)}{" "}
						tokens a day, reset at {localTime(nextMidnightUtc())}
					</li>
					<li>
						<span className="icon check"></span>Free. No payment is collected.
					</li>
				</ul>
			</section>
		);
	}

	function boundary(status) {
		return (
			<section className="cloud-boundary">
				<h3>
					<span className="icon phone_android"></span> On phone ·{" "}
					<span className="icon cloud"></span> In cloud
				</h3>
				<p>
					Your project, its files and every command stay on this phone. Your
					messages, and the parts of files the agent reads or writes, go to Kite
					Cloud and then to {status.provider || "its model provider"} to write
					the answer.
				</p>
				<p>
					Secret files (.env, keys, keystores, credentials) are never sent with
					Kite Cloud. Kite Cloud keeps your account name and a usage list (time,
					model, token counts) for {status.retentionDays} days, never your
					prompts or code. You can delete it below at any time.
				</p>
			</section>
		);
	}

	function signInCard() {
		const words = signInWords(cloud.cachedStatus().signIn?.[0]);
		return (
			<section className="plan-card">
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
		const $code = <div className="cloud-code">{start.userCode}</div>;
		$body.lastElementChild.replaceWith(
			<section className="plan-card">
				<h2>{words.title}</h2>
				{$code}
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
					onclick={() => {
						signIn?.abort();
						void render();
					}}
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

	async function accountCard(status) {
		let account;
		try {
			account = await cloud.me();
		} catch (error) {
			if (!cloud.session()) return signInCard();
			return <p className="cloud-error">{error.message}</p>;
		}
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
				{account.recent.length ? (
					<details className="cloud-recent">
						<summary>Recent requests</summary>
						{account.recent.slice(0, 10).map((item) => (
							<div className="cloud-recent-row">
								<span>{localTime(new Date(item.at))}</span>
								<span>
									{item.status === 200
										? `${item.input + item.output} tokens`
										: `failed (${item.status}), not counted`}
								</span>
							</div>
						))}
					</details>
				) : null}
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
					<button type="button" className="secondary" onclick={signOut}>
						Sign out
					</button>
					<button type="button" className="danger" onclick={remove}>
						Delete account and data
					</button>
				</div>
			</section>
		);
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

function meter(label, used, limit, format = String) {
	const share = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
	return (
		<div className="cloud-meter">
			<div className="cloud-meter-label">
				<span>{label}</span>
				<span>
					{format(used)} / {format(limit)}
				</span>
			</div>
			<div className="cloud-meter-bar">
				<div
					className={share >= 90 ? "full" : ""}
					style={{ width: `${share}%` }}
				></div>
			</div>
		</div>
	);
}

function formatTokens(value) {
	if (value >= 1000000)
		return `${(value / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
	if (value >= 1000) return `${Math.round(value / 1000)}k`;
	return String(value);
}

function nextMidnightUtc() {
	const now = new Date();
	return new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
	);
}

function localTime(date) {
	return date.toLocaleString([], {
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
	});
}

/** What the sign-in steps say, for Clerk (a Kite page) or GitHub (a code). */
function signInWords(method) {
	if (method === "clerk") {
		return {
			about:
				"Sign in with Google or email on Kite's sign-in page. Kite Cloud keeps only your account name.",
			button: "Sign in",
			title: "Finish sign-in in your browser",
			open: "Open sign-in page",
			waiting:
				"Check that the page shows this code, then tap Link. Kite signs in by itself…",
			copy: false,
		};
	}
	return {
		about:
			"Kite asks GitHub only for your username. No GitHub access to your code is requested.",
		button: "Sign in with GitHub",
		title: "Enter this code on GitHub",
		open: "Copy code and open GitHub",
		waiting: "Waiting for you to approve on GitHub…",
		copy: true,
	};
}
