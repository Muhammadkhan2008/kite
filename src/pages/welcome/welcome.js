import { openAgent } from "ai/chatPanel";
import cloud from "ai/cloud";
import createComposer from "ai/composer";
import aiConfig from "ai/config";
import builtins from "builtins";
import { getResolvedKeyBindings } from "cm/commandRegistry";
import Checkbox from "components/checkbox";
import KiteLogo from "components/kiteLogo";
import cloneProject from "git/cloneProject";
import brand from "lib/brand";
import EditorFile from "lib/editorFile";
import platform from "lib/platform";
import settings from "lib/settings";
import themes, { apply as applyTheme } from "theme/list";
import accountButton from "./accountButton";

const IDEAS = [
	[
		"Portfolio site",
		"Build a modern one-page portfolio website with HTML, CSS and JS in a folder named portfolio.",
	],
	[
		"Python CLI",
		"Create a Python command-line todo manager in todo.py that stores tasks in a JSON file, then run it to test.",
	],
	[
		"Express API",
		"Set up a Node.js Express REST API in a folder named api with CRUD routes for notes, install dependencies and start it.",
	],
	[
		"Snake game",
		"Make a snake game in a single index.html file with a canvas, score and touch controls.",
	],
];
const QUICK_THEMES = [
	"Kite",
	"Kite Light",
	"Dracula",
	"Tokyo Night",
	"Catppuccin Mocha",
	"GitHub Light",
];

/**
 * Opens the Welcome tab as an EditorFile page
 */
export default function openWelcomeTab() {
	const existingFile = editorManager.files.find((f) => f.id === "welcome-tab");
	if (existingFile) {
		existingFile.makeActive();
		return;
	}

	const account = accountButton();
	const welcomeFile = new EditorFile("Home", {
		id: "welcome-tab",
		render: true,
		type: "page",
		content: createWelcomeContent(account.$el),
		tabIcon: "icon kite-agent",
		hideQuickTools: true,
	});

	welcomeFile.setCustomTitle(() => brand.name);
	welcomeFile.on("close", account.dispose);
}

function createWelcomeContent($account) {
	const bindings = getResolvedKeyBindings();
	// Shortcuts only help with a hardware keyboard.
	const showKeys = !window.matchMedia?.("(pointer: coarse)").matches;
	const kb = (name) => {
		const binding = showKeys && bindings[name];
		return binding?.key ? binding.key.split("|")[0].replace(/-/g, "+") : "";
	};
	const composer = createComposer({
		rows: 3,
		placeholder: "Describe an app, a fix or a feature…",
		onSubmit: (text) => {
			if (startAgent(text, composer.pictures)) composer.clear();
		},
	});

	return (
		<div id="welcome-tab" className="welcome-page kite-home scroll">
			<header className="home-brand">
				{KiteLogo({ size: 26 })}
				<span className="home-name">{brand.name}</span>
				{$account}
			</header>

			<section className="home-agent">
				<h1>What should we build?</h1>
				<p>
					The agent writes code, edits files and runs commands, on this phone or
					on your cloud VM.
				</p>
				{composer.$el}
				<div className="home-list ideas">
					{IDEAS.map(([label, prompt]) => (
						<div
							className="home-row"
							onclick={() => {
								composer.$input.value = prompt;
								composer.$input.focus();
							}}
						>
							<span className="icon kite-agent"></span>
							<span className="row-label">{label}</span>
							<span className="icon arrow_forward"></span>
						</div>
					))}
				</div>
			</section>

			<section className="home-section">
				<h2>Start</h2>
				<div className="home-list">
					<QuickTile
						icon="add"
						label={strings["new file"]}
						hint={kb("newFile")}
						onClick={() => acode.exec("new-file")}
					/>
					<QuickTile
						icon="folder_open"
						label={strings["open folder"]}
						hint={kb("openFolder")}
						onClick={() => acode.exec("open-folder")}
					/>
					{platform.localExecution && (
						<QuickTile
							icon="git"
							label="Clone repository"
							onClick={cloneProject}
						/>
					)}
					{platform.localExecution && (
						<QuickTile
							icon="square-terminal"
							label="Alpine terminal"
							hint={kb("toggleTerminalPanel")}
							onClick={() => acode.exec("toggle-terminal-panel")}
						/>
					)}
					<QuickTile
						icon="historyrestore"
						label={strings.recent}
						onClick={() => acode.exec("recent")}
					/>
					<QuickTile
						icon="document-text-outline"
						label={strings["open file"]}
						hint={kb("openFile")}
						onClick={() => acode.exec("open-file")}
					/>
					<QuickTile
						icon="tune"
						label="Commands"
						hint={kb("openCommandPalette")}
						onClick={() => acode.exec("command-palette")}
					/>
				</div>
			</section>

			<section className="home-section">
				<h2>Toolkit</h2>
				<div className="home-list">
					<FeatureRow
						icon="extension"
						title="Extensions"
						subtitle={`${builtins.activeCount} of ${builtins.list().length} built-in on · store and GitHub`}
						onClick={() => acode.exec("open", "plugins")}
					/>
					{platform.localExecution && (
						<FeatureRow
							icon="brain"
							title="Offline AI"
							subtitle="Run a model on this phone, no internet needed"
							onClick={() => acode.exec("open", "offline-ai")}
						/>
					)}
					{platform.localExecution && (
						<FeatureRow
							icon="github"
							title="Dev Tools"
							subtitle="GitHub, Docker, Ollama, VPS and tokens"
							onClick={() => acode.exec("open", "dev-tools")}
						/>
					)}
					<FeatureRow
						icon="settings"
						title={strings.settings}
						subtitle="Editor, terminal, AI and more"
						onClick={() => acode.exec("open", "settings")}
					/>
				</div>
			</section>

			<section className="home-section">
				<h2>Theme</h2>
				<div className="theme-chips">{themeChips()}</div>
			</section>

			<section className="home-section">
				<div
					className="cloud-banner"
					onclick={() => acode.exec("open", "ai-cloud")}
				>
					<div>
						<strong>
							{brand.name} Cloud
							{!cloud.isAvailable() && (
								<span className="soon-badge">Coming soon</span>
							)}
						</strong>
						<small>Use the agent without your own API key</small>
					</div>
					<span className="icon arrow_forward"></span>
				</div>
			</section>

			<section className="home-footer">
				{createStartupToggle()}
				<div className="home-links">
					<span onclick={() => acode.exec("open", "help")}>{strings.help}</span>
					<span onclick={() => acode.exec("open", "about")}>
						{strings.about}
					</span>
				</div>
			</section>
		</div>
	);
}

function startAgent(task, pictures) {
	if (!aiConfig.isReady()) {
		acode.exec("open", "ai-settings");
		return false;
	}
	openAgent(task, pictures);
	return true;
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

function QuickTile({ icon, label, hint, onClick }) {
	return (
		<div className="home-row" onclick={onClick}>
			<span className={`icon ${icon}`}></span>
			<span className="row-label">{label}</span>
			{hint && <kbd>{hint}</kbd>}
		</div>
	);
}

function FeatureRow({ icon, title, subtitle, onClick }) {
	return (
		<div className="home-row" onclick={onClick}>
			<span className={`icon ${icon}`}></span>
			<span className="row-label">
				{title}
				<small>{subtitle}</small>
			</span>
			<span className="icon keyboard_arrow_right"></span>
		</div>
	);
}

function themeChips() {
	const current = settings.value.appTheme?.toLowerCase();
	const wanted = QUICK_THEMES.map((name) => name.toLowerCase());
	return themes
		.list()
		.filter((theme) => wanted.includes(theme.id))
		.sort((a, b) => wanted.indexOf(a.id) - wanted.indexOf(b.id))
		.map((theme) => {
			const $chip = (
				<span
					className={`theme-chip${theme.id === current ? " active" : ""}`}
					onclick={() => {
						applyTheme(theme.id);
						for (const $other of $chip.parentElement.children) {
							$other.classList.toggle("active", $other === $chip);
						}
					}}
				>
					<i></i>
					{theme.name}
				</span>
			);
			$chip.style.setProperty("--chip-color", theme.primaryColor);
			return $chip;
		});
}
