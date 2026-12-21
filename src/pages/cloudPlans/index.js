import "./style.scss";
import Page from "components/page";
import toast from "components/toast";
import actionStack from "lib/actionStack";

const WAITLIST_STORAGE = "ai.cloud.waitlist";

const PLANS = [
	{
		id: "byok",
		name: "BYOK",
		price: "Free",
		status: "Available now",
		available: true,
		features: [
			"Use your own API key",
			"OpenAI, Claude, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI",
			"Local models with Ollama",
			"Keys stay on your device",
		],
	},
	{
		id: "cloud-pro",
		name: "Cloud Pro",
		price: "Subscription",
		status: "Coming soon",
		highlight: true,
		features: [
			"No API key needed",
			"Top coding models included",
			"Chat history synced across devices",
			"Project-wide context & agent mode",
		],
	},
	{
		id: "cloud-team",
		name: "Cloud Team",
		price: "Subscription",
		status: "Coming soon",
		features: [
			"Everything in Pro",
			"Shared prompts & snippets",
			"Central billing and usage limits",
			"Priority support",
		],
	},
];

/** Plans page: BYOK today, cloud subscriptions announced as coming soon. */
export default function cloudPlans() {
	const $page = Page("AI Cloud");
	$page.body = (
		<main className="cloud-plans main scroll">
			<header className="cloud-hero">
				<span className="icon cloud"></span>
				<h1>AI Cloud</h1>
				<p>
					Today the assistant runs on your own key. A managed cloud subscription
					is on the way — no keys, bigger models, synced chats.
				</p>
			</header>
			{PLANS.map(planCard)}
			<p className="cloud-note">
				No payment is collected in this version. Subscriptions will be offered
				through the app store when they launch.
			</p>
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
