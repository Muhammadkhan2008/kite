import aiConfig from "ai/config";
import builtins from "builtins";
import { getResolvedKeyBindings } from "cm/commandRegistry";
import Checkbox from "components/checkbox";
import logoSrc from "components/logo/logo.png?inline";
import brand from "lib/brand";
import config from "lib/config";
import EditorFile from "lib/editorFile";
import platform from "lib/platform";
import settings from "lib/settings";
import themes, { apply as applyTheme } from "theme/list";

/**
 * Opens the Welcome tab as an EditorFile page
 */
export default function openWelcomeTab() {
	// Check if welcome tab is already open
	const existingFile = editorManager.files.find((f) => f.id === "welcome-tab");
	if (existingFile) {
		existingFile.makeActive();
		return;
	}

	const welcomeContent = createWelcomeContent();

	const welcomeFile = new EditorFile("Welcome", {
		id: "welcome-tab",
		render: true,
		type: "page",
		content: welcomeContent,
		tabIcon: "icon acode",
		hideQuickTools: true,
	});

	// Set custom subtitle for the header
	welcomeFile.setCustomTitle(() => "Get Started");
}

/**
 * Creates the welcome tab content
 * @returns {HTMLElement}
 */
function createWelcomeContent() {
	const bindings = getResolvedKeyBindings();
	const kb = (name) => {
		const binding = bindings[name];
		return binding?.key ? binding.key.split("|")[0].replace(/-/g, "+") : "";
	};

	return (
		<div id="welcome-tab" className="welcome-page scroll">
			{/* Hero Section */}
			<header className="welcome-header">
				<img className="logo" src={logoSrc} width="48" height="48" alt="" />
				<div className="welcome-header-text">
					<h1>Welcome to {brand.name}</h1>
					<p className="tagline">
						{brand.tagline} for {platform.isIOS ? "iOS" : "Android"}
					</p>
				</div>
			</header>

			<section className="welcome-section">
				<div className="feature-grid">
					<FeatureCard
						icon="wand-sparkles"
						title="AI Assistant"
						subtitle={aiStatus()}
						accent
						onClick={() =>
							aiConfig.isReady()
								? acode.execCommand("ai-chat")
								: acode.exec("open", "ai-settings")
						}
					/>
					{platform.localExecution && (
						<FeatureCard
							icon="square-terminal"
							title="Alpine Terminal"
							subtitle="Linux shell via proot · apk"
							onClick={() => acode.exec("new-terminal")}
						/>
					)}
					<FeatureCard
						icon="extension"
						title="Extensions"
						subtitle={`${builtins.list().length} built-in · ${builtins.activeCount} active`}
						onClick={() => acode.exec("open", "builtin-extensions")}
					/>
					<FeatureCard
						icon="color_lenspalette"
						title="Themes"
						subtitle={`${themes.list().length - 1} app themes`}
						onClick={() => acode.exec("change-app-theme")}
					/>
				</div>
				<div className="theme-chips">{themeChips()}</div>
				<div
					className="cloud-banner"
					onclick={() => acode.exec("open", "ai-cloud")}
				>
					<span className="icon cloud"></span>
					<div>
						<strong>AI Cloud subscription</strong>
						<small>No API key needed · synced chats · bigger models</small>
					</div>
					<span className="soon-badge">Coming soon</span>
				</div>
			</section>

			{/* Get Started Section */}
			<section className="welcome-section">
				<h2 className="section-label">GET STARTED</h2>
				<div className="action-list">
					<ActionRow
						icon="add"
						label={strings["new file"]}
						shortcut={kb("newFile")}
						onClick={() => acode.exec("new-file")}
					/>
					<ActionRow
						icon="document-text-outline"
						label={strings["open file"]}
						shortcut={kb("openFile")}
						onClick={() => acode.exec("open-file")}
					/>
					<ActionRow
						icon="folder_open"
						label={strings["open folder"]}
						shortcut={kb("openFolder")}
						onClick={() => acode.exec("open-folder")}
					/>
					{platform.localExecution && (
						<ActionRow
							icon="terminal"
							label={strings.terminal}
							shortcut={kb("openTerminal")}
							onClick={() => acode.exec("new-terminal")}
						/>
					)}
					<ActionRow
						icon="historyrestore"
						label={strings.recent}
						onClick={() => acode.exec("recent")}
					/>
					<ActionRow
						icon="tune"
						label={strings["command palette"]}
						shortcut={kb("openCommandPalette")}
						onClick={() => acode.exec("command-palette")}
					/>
				</div>
			</section>

			{/* Configure Section */}
			<section className="welcome-section">
				<h2 className="section-label">CONFIGURE</h2>
				<div className="action-list">
					<ActionRow
						icon="settings"
						label={strings.settings}
						onClick={() => acode.exec("open", "settings")}
					/>
					<ActionRow
						icon="color_lenspalette"
						label={strings["change theme"]}
						onClick={() => acode.exec("change-app-theme")}
					/>
					<ActionRow
						icon="extension"
						label={strings.explore + " " + strings.plugins}
						onClick={() => acode.exec("open", "plugins")}
					/>
				</div>
			</section>

			{/* Learn Section */}
			<section className="welcome-section">
				<h2 className="section-label">LEARN</h2>
				<div className="action-list">
					<ActionRow
						icon="help"
						label={strings.help}
						onClick={() => acode.exec("open", "help")}
					/>
					<ActionRow
						icon="info_outline"
						label={strings.about}
						onClick={() => acode.exec("open", "about")}
					/>
				</div>
			</section>

			{/* Links Section */}
			<section className="welcome-section welcome-links">
				<h2 className="section-label">CONNECT</h2>
				<div className="link-row">
					<LinkItem icon="acode" label="Website" url={config.BASE_URL} />
					<LinkItem icon="github" label="GitHub" url={config.GITHUB_URL} />
					<LinkItem
						icon="telegram"
						label="Telegram"
						url={config.TELEGRAM_URL}
					/>
					<LinkItem icon="discord" label="Discord" url={config.DISCORD_URL} />
				</div>
			</section>

			<section className="welcome-section welcome-startup">
				{createStartupToggle()}
			</section>
		</div>
	);
}

function createStartupToggle() {
	const $toggle = Checkbox({
		text: strings["show welcome on startup"],
		checked: settings.value.showWelcomeOnStart,
		isSwitch: true,
	});
	$toggle.addEventListener("change", () => {
		settings.update({ showWelcomeOnStart: $toggle.checked }, false);
	});
	return $toggle;
}

function aiStatus() {
	if (!aiConfig.isReady()) return "BYOK · tap to add your API key";
	return `${aiConfig.activeProvider().name} · ${aiConfig.activeModel()}`;
}

function FeatureCard({ icon, title, subtitle, accent, onClick }) {
	return (
		<div className={`feature-card${accent ? " accent" : ""}`} onclick={onClick}>
			<span className={`icon ${icon}`}></span>
			<strong>{title}</strong>
			<small>{subtitle}</small>
		</div>
	);
}

function themeChips() {
	const quick = [
		"Dracula",
		"Nord",
		"Catppuccin Mocha",
		"Tokyo Night",
		"GitHub Light",
	];
	return themes
		.list()
		.filter((theme) =>
			quick.some((name) => name.toLowerCase() === theme.id.toLowerCase()),
		)
		.map((theme) => (
			<span
				className="theme-chip"
				style={{ "--chip-color": theme.primaryColor }}
				onclick={() => applyTheme(theme.id)}
			>
				<i></i>
				{theme.name}
			</span>
		));
}

/**
 * Action row component
 */
function ActionRow({ icon, label, shortcut, onClick }) {
	return (
		<div className="action-row" onclick={onClick}>
			<span className={`icon ${icon}`}></span>
			<span className="action-label">{label}</span>
			{shortcut && <span className="action-shortcut">{shortcut}</span>}
		</div>
	);
}

/**
 * Link item component - opens URL in external browser
 */
function LinkItem({ icon, label, url }) {
	const handleClick = (e) => {
		e.preventDefault();
		system.openInBrowser(url);
	};

	return (
		<a href={url} className="link-item" onclick={handleClick}>
			<span className={`icon ${icon}`}></span>
			<span>{label}</span>
		</a>
	);
}
