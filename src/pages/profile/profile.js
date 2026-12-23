import "./profile.scss";
import cloud from "ai/cloud";
import aiConfig from "ai/config";
import providers from "ai/providers";
import Page from "components/page";
import prompt from "dialogs/prompt";
import actionStack from "lib/actionStack";
import brand from "lib/brand";
import profile from "lib/profile";
import themeSetting from "pages/themeSetting";

/**
 * Profile: the local name, the current plan, connected AI providers and
 * shortcuts to the places people manage their setup.
 */
export default function Profile() {
	const page = Page("Profile");
	page.classList.add("profile-page");
	const header = <section className="profile-header" />;
	const plan = <section className="profile-card profile-plan" />;
	const keys = <section className="profile-card profile-keys" />;
	const links = (
		<section className="profile-card profile-links">
			{link("kite-agent", "AI providers and models", () =>
				openPage("ai-settings"),
			)}
			{link("github", "Dev Tools · GitHub, Docker, SSH", () =>
				openPage("dev-tools"),
			)}
			{link("settings", "Settings", () => openPage("settings"))}
			{link("extension", "Extensions", () => openPage("plugins"))}
			{link("color_lenspalette", "Themes", () => themeSetting())}
			{link("help", "Help and feedback", () => openPage("help"))}
			{link("info_outline", `About ${brand.name}`, () => openPage("about"))}
		</section>
	);

	page.body = (
		<main className="main scroll profile">
			{header}
			{plan}
			{keys}
			{links}
		</main>
	);

	const offProfile = profile.onChange(render);
	const offAi = aiConfig.onChange(render);
	const offCloud = cloud.onChange(render);
	render();

	actionStack.push({ id: "profile", action: page.hide });
	page.onhide = () => {
		offProfile();
		offAi();
		offCloud();
		actionStack.remove("profile");
	};
	app.append(page);
	return page;

	function render() {
		const { name } = profile.get();
		header.replaceChildren(
			<span className="profile-avatar">
				{profile.initials(name) || <span className="icon account_circle" />}
			</span>,
			<div className="profile-identity">
				<strong>{name || "Your profile"}</strong>
				<small>Local profile · stored on this device</small>
			</div>,
			<button
				type="button"
				className="icon edit"
				aria-label="Edit name"
				onclick={editName}
			/>,
		);
		plan.replaceChildren(...planCard());
		keys.replaceChildren(...providerList());
	}

	async function editName() {
		const name = await prompt("Your name", profile.get().name, "text", {
			placeholder: "Name shown in Kite",
		});
		if (name === null || name === undefined) return;
		profile.update({ name: String(name).trim().slice(0, 40) });
	}

	function openPage(name) {
		page.hide();
		acode.exec("open", name);
	}
}

function planCard() {
	const { plan, usage } = cloud.account();
	return [
		<div className="profile-card-head">
			<span className="profile-badge">{plan?.name || "Free"}</span>
			<strong>{plan ? `${brand.name} Cloud` : "Bring your own key"}</strong>
		</div>,
		<p>
			{plan && usage
				? `${cloud.requestsLeft()} of ${usage.limitRequests} requests left today. Your own keys work next to it.`
				: `Use the agent with your own provider key. Nothing is charged by ${brand.name}.`}
		</p>,
		<div className="profile-cloud">
			<div>
				<strong>{brand.name} Cloud</strong>
				<small>Use the agent without your own API key.</small>
			</div>
			<button
				type="button"
				className="profile-soon"
				onclick={() => acode.exec("open", "ai-cloud")}
			>
				{cloudState()}
			</button>
		</div>,
	];
}

function cloudState() {
	if (!cloud.isAvailable()) return "Coming soon";
	return cloud.session() ? "Signed in" : "Open";
}

function providerList() {
	const connected = providers.filter(
		(provider) => provider.needsKey && aiConfig.hasKey(provider.id),
	);
	const active = aiConfig.activeProvider();
	const rows = connected.map((provider) => (
		<li>
			<span className="icon vpn_key" aria-hidden="true" />
			<span className="profile-key-name">{provider.name}</span>
			{provider.id === active.id && (
				<span className="profile-pill">Active</span>
			)}
		</li>
	));
	return [
		<div className="profile-card-head">
			<strong>Connected providers</strong>
			<small>{connected.length}</small>
		</div>,
		rows.length ? (
			<ul>{rows}</ul>
		) : (
			<p>No API key yet. Add one in AI providers to start the agent.</p>
		),
	];
}

function link(icon, text, onclick) {
	return (
		<button type="button" className="profile-link" onclick={onclick}>
			<span className={`icon ${icon}`} aria-hidden="true" />
			<span>{text}</span>
			<span className="icon keyboard_arrow_right" aria-hidden="true" />
		</button>
	);
}
