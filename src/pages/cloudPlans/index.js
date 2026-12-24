import "./style.scss";
import cloud from "ai/cloud";
import Page from "components/page";
import toast from "components/toast";
import actionStack from "lib/actionStack";
import cloudAccount from "./account";

const WAITLIST_STORAGE = "ai.cloud.waitlist";

const PLANS = [
	{
		id: "byok",
		name: "Your own key",
		price: "Free",
		status: "Available now",
		available: true,
		features: [
			"OpenAI, Claude, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI",
			"Local models with Ollama",
			"Keys stay on your device",
			"Your provider bills you directly",
		],
	},
	{
		id: "kite-cloud",
		name: "Kite Cloud",
		price: "Plan limits shown before launch",
		status: "Coming soon",
		highlight: true,
		features: [
			"Use Kite Agent without your own API key",
			"Sign in with GitHub",
			"Daily usage shown in the app, with its reset time",
		],
	},
];

/**
 * Kite Cloud: the live account when a server is set up, otherwise your-own-
 * key today and Kite Cloud announced as coming soon.
 * @param {{signIn?: boolean}} [options] signIn: start signing in right away
 */
export default function cloudPlans(options) {
	const live = cloud.isAvailable();
	const $page = Page("Kite Cloud");
	$page.body = (
		<main className="cloud-plans main scroll">
			<header className="cloud-hero">
				<span className="icon cloud"></span>
				<h1>Kite Cloud</h1>
				<p>
					{live
						? "Use Kite Agent without bringing your own API key. Usage and limits are shown below."
						: "Today the agent runs on your own key. Kite Cloud will let you use it without one."}
				</p>
			</header>
			{live ? cloudAccount(options) : PLANS.map(planCard)}
			{live && planCard(PLANS[0])}
			<p className="cloud-note">No payment is collected in this version.</p>
		</main>
	);

	actionStack.push({ id: "cloud-plans", action: $page.hide });
	$page.onhide = () => actionStack.remove("cloud-plans");
	app.append($page);
}

function planCard(plan) {
	const joined = localStorage.getItem(WAITLIST_STORAGE) === "1";
	return (
		<section className={`plan-card${plan.highlight ? " highlight" : ""}`}>
			<div className="plan-top">
				<h2>{plan.name}</h2>
				<span className={`plan-badge${plan.available ? " ok" : ""}`}>
					{plan.status}
				</span>
			</div>
			<div className="plan-price">{plan.price}</div>
			<ul>
				{plan.features.map((feature) => (
					<li>
						<span className="icon check"></span>
						{feature}
					</li>
				))}
			</ul>
			{plan.available ? (
				<button type="button" onclick={openAiSettings}>
					Set up your key
				</button>
			) : (
				<button
					type="button"
					className="secondary"
					disabled={joined}
					onclick={function () {
						localStorage.setItem(WAITLIST_STORAGE, "1");
						this.disabled = true;
						this.textContent = "Reminder saved on this phone";
						toast(
							"Saved on this phone only. Kite shows a notice here when Cloud launches; nothing is sent anywhere.",
						);
					}}
				>
					{joined ? "Reminder saved on this phone" : "Remind me on this phone"}
				</button>
			)}
		</section>
	);
}

async function openAiSettings() {
	const { default: aiSettings } = await import("settings/aiSettings");
	aiSettings();
}
