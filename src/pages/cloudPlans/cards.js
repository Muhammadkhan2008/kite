import { formatTokens, localTime, nextMidnightUtc } from "./format";
import upgradePart from "./upgradePart";

/** What the server wants users to know now: paused, being set up, news. */
export function noticeCards({ ok, maintenance, announcement, signupsOpen }) {
	const cards = [];
	if (maintenance) {
		cards.push(
			<section className="cloud-notice warn" role="status">
				<h3>Kite Cloud is paused</h3>
				<p>{maintenance}</p>
				<p className="cloud-muted">Your own API key still works.</p>
			</section>,
		);
	} else if (!ok) {
		cards.push(
			<section className="cloud-notice warn" role="status">
				<h3>Kite Cloud is being set up</h3>
				<p>
					{
						"You can sign in already, but the agent cannot use Kite Cloud yet: no model is switched on. Your own API key works meanwhile."
					}
				</p>
			</section>,
		);
	}
	if (announcement) {
		cards.push(
			<section className="cloud-notice" role="status">
				<h3>News</h3>
				<p>{announcement}</p>
			</section>,
		);
	}
	if (ok && signupsOpen === false) {
		cards.push(
			<section className="cloud-notice" role="status">
				<p>
					New accounts are closed right now. If you already have one, you can
					still sign in.
				</p>
			</section>,
		);
	}
	return cards;
}

/** The plan: the account's own when signed in, else the one new users get. */
export function planCard(status) {
	const { plan, models, ok, maintenance } = status;
	const names = (models || []).map((model) => model.id);
	return (
		<section className="plan-card highlight">
			<div className="plan-top">
				<h2>Kite Cloud · {plan.name}</h2>
				<span className={`plan-badge${ok ? " ok" : ""}`}>
					{ok ? "Available" : maintenance ? "Paused" : "Being set up"}
				</span>
			</div>
			{plan.note ? <p className="cloud-muted">{plan.note}</p> : null}
			<ul>
				{feature("No API key needed")}
				{names.length
					? feature(
							`${names.length > 1 ? "Models" : "Model"}: ${names.join(", ")}`,
						)
					: null}
				{feature(
					`${plan.dailyRequests} requests and ${formatTokens(plan.dailyTokens)} tokens a day, reset at ${localTime(nextMidnightUtc())}`,
				)}
				{feature("Free. No payment is collected.")}
			</ul>
			{upgradePart(status)}
		</section>
	);
}

/** What stays on the phone and what leaves it. */
export function boundary(status) {
	return (
		<section className="cloud-boundary">
			<h3>
				<span className="icon phone_android"></span> On phone ·{" "}
				<span className="icon cloud"></span> In cloud
			</h3>
			<p>
				Your project, its files and every command stay on this phone. Your
				messages, and the parts of files the agent reads or writes, go to Kite
				Cloud and then to {status.provider || "its model provider"} to write the
				answer.
			</p>
			<p>
				Secret files (.env, keys, keystores, credentials) are not sent with Kite
				Cloud, and values from the project's .env files are blanked out when a
				command prints them. Kite Cloud saves your account name and a usage list
				(time, model, token counts) for {status.retentionDays} days, never your
				prompts or code. An answer stays in the server's memory for up to a
				minute, so a lost connection does not use up a second request.
			</p>
			<p>
				You can delete your account below at any time. Only a one-way code of
				your account id with today's count is kept until tomorrow (longer for a
				blocked account), so a new account does not reset the limit.
			</p>
		</section>
	);
}

/** A labelled bar: how much of a daily limit is used. */
export function meter(label, used, limit, format = String) {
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

/** The last requests: when, and what each one used. */
export function recentRequests(recent) {
	if (!recent?.length) return null;
	return (
		<details className="cloud-recent">
			<summary>Recent requests</summary>
			{recent.slice(0, 10).map((item) => (
				<div className="cloud-recent-row">
					<span>
						{localTime(new Date(item.at))} · {item.model}
					</span>
					<span>{outcome(item)}</span>
				</div>
			))}
		</details>
	);
}

function outcome(item) {
	if (item.status === 200) return `${item.input + item.output} tokens`;
	if (item.status === 499) return "stopped, not counted";
	return `failed (${item.status}), not counted`;
}

function feature(text) {
	return (
		<li>
			<span className="icon check"></span>
			{text}
		</li>
	);
}
