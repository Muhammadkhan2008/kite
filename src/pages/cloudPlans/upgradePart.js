import { copyText } from "builtins/editorUtils";

/**
 * Where to ask for a bigger plan. Nothing is sold in the app: the owner of
 * the server changes plans by hand, so the user writes a mail.
 * @param {{upgradeEmail?: string, plan: {name: string}, user?: {login: string}}} status
 */
export default function upgradePart({ upgradeEmail, plan, user }) {
	if (!upgradeEmail) return null;
	return (
		<div className="cloud-upgrade">
			<p>
				Need more? Plans are changed by email for now. Write to{" "}
				<strong>{upgradeEmail}</strong> which plan you want.
			</p>
			<button
				type="button"
				onclick={() =>
					system.openInBrowser(mailLink(upgradeEmail, plan, user?.login))
				}
			>
				Ask for a bigger plan
			</button>
			{/* A phone without a mail app does nothing with the button above. */}
			<button
				type="button"
				className="secondary"
				onclick={() => copyText(upgradeEmail)}
			>
				Copy the address
			</button>
		</div>
	);
}

function mailLink(address, plan, login) {
	const body = [
		"I would like to change my Kite Cloud plan.",
		"",
		`Account: ${login || "not signed in yet"}`,
		`Plan now: ${plan.name}`,
		"What I need: ",
	].join("\r\n");
	return `mailto:${address}?subject=${encodeURIComponent("Kite Cloud plan")}&body=${encodeURIComponent(body)}`;
}
