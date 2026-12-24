import "./profile.scss";
import cloud from "ai/cloud";
import aiConfig from "ai/config";
import Page from "components/page";
import prompt from "dialogs/prompt";
import actionStack from "lib/actionStack";
import brand from "lib/brand";
import profile from "lib/profile";
import themeSetting from "pages/themeSetting";
import accountCard from "./account";
import providerList from "./providerList";

/**
 * Profile: the local name, the Kite account with its sign-in, connected AI
 * providers and shortcuts to the places people manage their setup.
 */
export default function Profile() {
	const page = Page("Profile");
	page.classList.add("profile-page");
	const header = <section className="profile-header" />;
	const account = <section className="profile-card profile-account" />;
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
			{account}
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
		const login = cloud.session()?.login;
		header.replaceChildren(
			<span className="profile-avatar">
				{profile.initials(name || login) || (
					<span className="icon account_circle" />
				)}
			</span>,
			<div className="profile-identity">
				<strong>{name || login || "Your profile"}</strong>
				<small>
					{login
						? `Signed in as ${login}`
						: "Not signed in · this name stays on this phone"}
				</small>
			</div>,
			<button
				type="button"
				className="icon edit"
				aria-label="Edit name"
				onclick={editName}
			/>,
		);
		account.replaceChildren(...accountCard());
		keys.replaceChildren(...providerList(() => openPage("ai-settings")));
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

function link(icon, text, onclick) {
	return (
		<button type="button" className="profile-link" onclick={onclick}>
			<span className={`icon ${icon}`} aria-hidden="true" />
			<span>{text}</span>
			<span className="icon keyboard_arrow_right" aria-hidden="true" />
		</button>
	);
}
