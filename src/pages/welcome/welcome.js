import { openAgent } from "ai/chatPanel";
import aiConfig from "ai/config";
import builtins from "builtins";
import { getResolvedKeyBindings } from "cm/commandRegistry";
import Checkbox from "components/checkbox";
import NovaLogo from "components/novaLogo";
import brand from "lib/brand";
import EditorFile from "lib/editorFile";
import platform from "lib/platform";
import settings from "lib/settings";
import themes, { apply as applyTheme } from "theme/list";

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
	"Nova",
	"Nova Light",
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

	const welcomeFile = new EditorFile("Welcome", {
		id: "welcome-tab",
		render: true,
		type: "page",
		content: createWelcomeContent(),
		tabIcon: "icon wand-sparkles",
		hideQuickTools: true,
	});

	welcomeFile.setCustomTitle(() => "Home");
}

function createWelcomeContent() {
	const bindings = getResolvedKeyBindings();
	const kb = (name) => {
		const binding = bindings[name];
		return binding?.key ? binding.key.split("|")[0].replace(/-/g, "+") : "";
	};
	const $prompt = (
		<textarea
			className="agent-input"
			rows="3"
			placeholder="Describe an app, a fix or a feature…"
			onkeydown={(event) => {
				if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
					event.preventDefault();
					startAgent($prompt.value);
				}
			}}
		></textarea>
	);

	return (
		<div id="welcome-tab" className="welcome-page nova-home scroll">
			<header className="home-hero">
				{NovaLogo({ size: 52 })}
				<div>
					<h1>{brand.name}</h1>
					<p>{brand.tagline}</p>
				</div>
			</header>

			<section className="agent-card">
				<div className="agent-card-head">
					<span className="icon wand-sparkles"></span>
					<strong>What do you want to build today?</strong>
				</div>
				{$prompt}
				<div className="agent-card-foot">
					<span
						className={`agent-model${aiConfig.isReady() ? "" : " warn"}`}
						onclick={() => acode.exec("open", "ai-settings")}
					>
						{aiStatus()}
					</span>
					<button type="button" onclick={() => startAgent($prompt.value)}>
						<span className="icon send"></span>
						Start agent
					</button>
				</div>
				<div className="idea-chips">
					{IDEAS.map(([label, prompt]) => (
						<span
							onclick={() => {
								$prompt.value = prompt;
								$prompt.focus();
							}}
						>
							{label}
						</span>
					))}
				</div>
			</section>

			<section className="home-section">
				<h2>Start</h2>
				<div className="quick-grid">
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
							icon="square-terminal"
							label="Alpine terminal"
							hint={kb("openTerminal")}
							onClick={() => acode.exec("new-terminal")}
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
				<h2>Your toolkit</h2>
				<div className="feature-list">
					<FeatureRow
						icon="extension"
						title="Built-in extensions"
						subtitle={`${builtins.list().length} included · ${builtins.activeCount} active`}
						onClick={() => acode.exec("open", "builtin-extensions")}
					/>
					<FeatureRow
						icon="apps"
						title="Plugin marketplace"
						subtitle="Install community plugins"
						onClick={() => acode.exec("open", "plugins")}
					/>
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

			<section
				className="cloud-banner"
				onclick={() => acode.exec("open", "ai-cloud")}
			>
				<span className="icon cloud"></span>
				<div>
					<strong>{brand.name} Cloud</strong>
					<small>No API key · bigger models · synced chats</small>
				</div>
				<span className="soon-badge">Coming soon</span>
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

function startAgent(prompt) {
	const task = prompt.trim();
	if (!aiConfig.isReady()) {
		acode.exec("open", "ai-settings");
		return;
	}
	openAgent(task || undefined);
}

function aiStatus() {
	if (!aiConfig.isReady()) return "⚠ Add your API key (BYOK)";
	return `● ${aiConfig.activeProvider().name} · ${aiConfig.activeModel()}`;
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
		<div className="quick-tile" onclick={onClick}>
			<span className={`icon ${icon}`}></span>
			<span className="quick-label">{label}</span>
			{hint && <small>{hint}</small>}
		</div>
	);
}

function FeatureRow({ icon, title, subtitle, onClick }) {
	return (
		<div className="feature-row" onclick={onClick}>
			<span className={`icon ${icon}`}></span>
			<div>
				<strong>{title}</strong>
				<small>{subtitle}</small>
			</div>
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
