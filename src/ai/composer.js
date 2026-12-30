import "./composer.scss";
import agentWorkspace from "agent/agentWorkspace";
import {
	chooseProject,
	missingProject,
	onProjectChange,
} from "agent/workspace";
import toast from "components/toast";
import vms from "vm/vms";
import cloud from "./cloud";
import commandList from "./commandList";
import aiConfig from "./config";
import mentionList from "./mentionList";
import pictureTray from "./pictureTray";

export const PERMISSIONS = {
	plan: "Plan first",
	ask: "Ask first",
	edits: "Auto-edit",
	auto: "Full auto",
};

/**
 * The prompt box shared by the agent panel and the home screen: a growing
 * textarea with workspace and permission chips, a send/stop button and the
 * active model underneath.
 * @param {{placeholder?: string, rows?: number, onSubmit: (text: string) => void, onStop?: () => void}} options
 *   onSubmit: `pictures` of the composer go with the text
 */
export default function createComposer({
	placeholder = "",
	rows = 1,
	onSubmit,
	onStop,
}) {
	let busy = false;
	let lastAsked = 0;
	const tray = pictureTray();
	const $input = (
		<textarea
			className="ai-input"
			rows={String(rows)}
			placeholder={placeholder}
			oninput={onInput}
			onpaste={tray.onpaste}
			onkeydown={(event) => {
				if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
					event.preventDefault();
					submit();
				}
			}}
		></textarea>
	);
	const files = mentionList($input, onInput);
	const commands = commandList($input, onInput);
	const $send = (
		<button
			type="button"
			className="ai-send"
			title="Send (Ctrl+Enter)"
			onclick={submit}
		>
			<span className="icon arrow_upward"></span>
		</button>
	);
	const $stop = (
		<button
			type="button"
			className="ai-stop"
			title="Stop"
			hidden
			onclick={() => onStop?.()}
		>
			<span className="icon stop"></span>
		</button>
	);
	const $place = <span></span>;
	const $placeIcon = <span></span>;
	const $workspace = <span></span>;
	const $permissionLabel = <span></span>;
	const $permission = (
		<span
			className="ai-chip"
			title="Agent permissions"
			onclick={cyclePermission}
		>
			<span className="icon zap"></span>
			{$permissionLabel}
		</span>
	);
	const $status = (
		<span
			className="ai-model"
			title="Change model"
			onclick={async () => {
				if (aiConfig.activeProvider().cloud && !aiConfig.isReady()) {
					const { default: cloudPage } = await import("pages/cloudPlans");
					return cloudPage({ signIn: !cloud.session() });
				}
				if (!aiConfig.isReady()) return openAiSettings();
				const { pickModel } = await import("settings/aiSettings");
				if (await pickModel()) refresh();
			}}
		></span>
	);
	const $el = (
		<div className="ai-composer">
			{files.$el}
			{commands.$el}
			<div className="ai-box">
				{tray.$el}
				{$input}
				<div className="ai-toolbar">
					<span
						className="ai-chip ai-place"
						title="Where the agent works: on this phone or on your cloud VM. Tap to switch."
						onclick={async () => {
							const { choosePlace } = await import("settings/vmSettings");
							await choosePlace();
						}}
					>
						{$placeIcon}
						{$place}
					</span>
					<span
						className="ai-chip ai-project"
						title="Project the agent works in. Tap to switch."
						onclick={async () => {
							if (vms.active()) {
								const { chooseFolder } = await import("settings/vmSettings");
								await chooseFolder(vms.active());
							} else await chooseProject();
							refresh();
						}}
					>
						<span className="icon folder-outline"></span>
						{$workspace}
					</span>
					{$permission}
					<span className="spacer"></span>
					{files.$button}
					{tray.$button}
					{$stop}
					{$send}
				</div>
			</div>
			{$status}
		</div>
	);

	const unsubscribe = aiConfig.onChange(refresh);
	const unsubscribeCloud = cloud.onChange(refresh);
	const unsubscribeProject = onProjectChange(refresh);
	const unsubscribePlace = vms.onChange(refresh);
	refresh();

	return {
		$el,
		$input,
		refresh,
		get pictures() {
			return tray.list;
		},
		addPictures: tray.add,
		dispose() {
			unsubscribe();
			unsubscribeCloud();
			unsubscribeProject();
			unsubscribePlace();
		},
		setBusy(value) {
			busy = value;
			$stop.hidden = !busy;
			onInput();
		},
		setText(text) {
			$input.value = text;
			onInput();
		},
		setPlaceholder(text) {
			$input.placeholder = text;
		},
		showPermission(visible) {
			$permission.hidden = !visible;
			commands.isOff = !visible;
		},
		clear() {
			$input.value = "";
			files.hide();
			commands.hide();
			tray.clear();
			onInput();
		},
	};

	/** While a task runs, Send only shows when there is something to say. */
	function onInput() {
		$send.hidden = busy && !$input.value.trim();
		autoGrow($input);
	}

	function submit() {
		const text = $input.value.trim();
		if (text || tray.list.length) onSubmit(text || "Look at this picture.");
	}

	async function refresh() {
		const ready = aiConfig.isReady();
		const cloudProvider = aiConfig.activeProvider().cloud;
		const model = shortModel(aiConfig.activeModel());
		$status.textContent = ready
			? `${aiConfig.providerName()} · ${model || "choose a model"}${leftToday(cloudProvider)} ▾`
			: cloudProvider
				? "Kite Cloud · tap to sign in"
				: "No API key · tap to add one";
		$status.classList.toggle("warn", !ready || !model);
		$permissionLabel.textContent =
			PERMISSIONS[aiConfig.value.permissionMode] || PERMISSIONS.edits;
		const vm = vms.active();
		$place.textContent = vm ? vm.name : "Local";
		$placeIcon.className = `icon ${vm ? "cloud" : "phone_android"}`;
		$place.parentElement?.classList.toggle("active", !!vm);
		const missing = vm ? null : missingProject();
		$workspace.parentElement?.classList.toggle("warn", !!missing);
		const asked = ++lastAsked;
		const name = missing ? `${missing.name} (closed)` : await workspaceName();
		// The project changed while Android was asked for the folder of the last one.
		if (asked === lastAsked) $workspace.textContent = name;
	}
}

async function workspaceName() {
	try {
		return (await agentWorkspace()).name;
	} catch (error) {
		console.error(error);
		return "";
	}
}

/** Kite Cloud requests left today, so the limit never comes as a surprise. */
function leftToday(cloudProvider) {
	const left = cloudProvider ? cloud.requestsLeft() : null;
	return left === null ? "" : ` · ${left} left today`;
}

export async function openAiSettings() {
	const { default: aiSettings } = await import("settings/aiSettings");
	aiSettings();
}

async function cyclePermission() {
	const order = Object.keys(PERMISSIONS);
	const current = aiConfig.value.permissionMode || "edits";
	const next = order[(order.indexOf(current) + 1) % order.length];
	await aiConfig.update({ permissionMode: next });
	toast(PERMISSIONS[next]);
}

function autoGrow($input) {
	$input.style.height = "auto";
	$input.style.height = `${Math.min($input.scrollHeight, 180)}px`;
}

/** "qwen/qwen3-coder:free" → "qwen3-coder:free" for the narrow footer. */
function shortModel(model = "") {
	return model.split("/").pop() || model;
}
