import cloud from "ai/cloud";
import brand from "lib/brand";

/** The Kite account on the profile page: sign in, or the plan and its use. */
export default function accountCard() {
	if (!cloud.isAvailable()) return comingSoon();
	return cloud.session() ? signedIn() : signedOut();
}

function signedOut() {
	return [
		<div className="profile-card-head">
			<strong>{brand.name} account</strong>
		</div>,
		<p>
			Sign in with Google or email to use the agent through {brand.name} Cloud,
			without your own API key. Everything else works without an account.
		</p>,
		<div className="profile-actions">
			<button
				type="button"
				className="primary"
				onclick={() => acode.exec("open", "sign-in")}
			>
				Sign in or create account
			</button>
			<button type="button" onclick={openCloud}>
				Plan and limits
			</button>
		</div>,
	];
}

function signedIn() {
	const { plan, usage } = cloud.account();
	return [
		<div className="profile-card-head">
			<strong>{brand.name} Cloud</strong>
			{plan && <span className="profile-badge">{plan.name}</span>}
		</div>,
		<p>
			{usage
				? `${cloud.requestsLeft()} of ${usage.limitRequests} requests left today. Your own keys work next to it.`
				: "Your own keys work next to it."}
		</p>,
		<div className="profile-actions">
			<button type="button" onclick={openCloud}>
				Manage account
			</button>
		</div>,
	];
}

function comingSoon() {
	return [
		<div className="profile-card-head">
			<strong>{brand.name} account</strong>
			<span className="profile-badge">Coming soon</span>
		</div>,
		<p>Until then the agent works with your own provider key.</p>,
	];
}

function openCloud() {
	acode.exec("open", "ai-cloud");
}
