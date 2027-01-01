import "./panel.scss";
import "./logos.scss";
import vault from "devTools/vault";
import { askWorkspace, getWorkspace, missingProject } from "agent/workspace";
import aiConfig from "ai/config";
import { getProvider } from "ai/providers";
import terminalPanel from "components/terminalPanel";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import runner from "./runner";

/**
 * Sidebar chat for one installed CLI: each message runs the CLI once in
 * Alpine and its output streams back as the reply.
 * @param {import("./clis").AgentCli} cli
 */
export default function createPanel(cli) {
	const state = { busy: false, runId: null, turns: 0 };
	const $messages = <div className="cli-messages scroll" />;
	const $input = (
		<textarea
			rows="1"
			placeholder={`Message ${cli.name}…`}
			onkeydown={onKey}
			oninput={autosize}
		/>
	);
	const $send = (
		<button
			type="button"
			className="cli-send icon arrow_upward"
			onclick={send}
		/>
	);
	const $folder = <span className="cli-folder" />;

	return [
		`kite-cli-${cli.id}`,
		`kite-cli-${cli.id}`,
		cli.name,
		init,
		false,
		refreshFolder,
	];

	function init(container) {
		container.classList.add("cli-panel");
		container.append(
			<header className="cli-header">
				<span className={`cli-badge kite-cli-${cli.id}`} />
				<div>
					<strong>{cli.name}</strong>
					{$folder}
				</div>
				<span
					className="icon square-terminal"
					title="Open full screen in the terminal"
					onclick={openInTerminal}
				/>
				<span className="icon add" title="New session" onclick={reset} />
			</header>,
			$messages,
			<div className="cli-composer">
				{$input}
				{$send}
			</div>,
		);
		renderEmpty();
		refreshFolder();
	}

	async function askKey(providerId) {
		if (providerId.startsWith("token:")) {
			const kind = providerId.slice(6);
			const token = await prompt(
				"GitHub token with Copilot Requests permission",
				"",
				"text",
			);
			if (!token?.trim()) return;
			vault.setToken(kind, token.trim());
			toast("Token saved on this device");
			renderEmpty();
			return;
		}
		const provider = getProvider(providerId);
		const key = await prompt(
			`${provider?.name || providerId} API key (stays on this device)`,
			"",
			"text",
		);
		if (!key?.trim()) return;
		aiConfig.setKey(providerId, key.trim());
		toast("API key saved on this device");
		renderEmpty();
	}

	function credentialNote() {
		const found = runner.credential(cli);
		if (!found && cli.isFree) {
			return (
				<p className="cli-note">
					Works without an API key, with {cli.name}'s free models. In this chat:{" "}
					{cli.policy}
				</p>
			);
		}
		if (!found) return "";
		const name =
			found.provider === "github"
				? "GitHub token"
				: `${getProvider(found.provider)?.name || found.provider} key`;
		return (
			<p className="cli-note">
				Uses your {name}. In this chat: {cli.policy} Kite's "Ask first" does not
				apply here; use full screen for step-by-step approval.
			</p>
		);
	}

	async function openInTerminal() {
		const missing = runner.missingKey(cli);
		if (missing) {
			await askKey(missing);
			if (runner.missingKey(cli)) return;
		}
		try {
			const workspace = await askWorkspace();
			const command = await runner.terminalCommand(
				cli,
				runner.projectPath(workspace),
			);
			await terminalPanel.run(`clear; ${command}`);
		} catch (error) {
			toast(error?.message || String(error));
		}
	}

	async function refreshFolder() {
		const missing = missingProject();
		if (missing) {
			$folder.textContent = `${missing.name} (closed)`;
			return;
		}
		const workspace = await getWorkspace();
		$folder.textContent =
			workspace.terminalPath ||
			`${workspace.name} (not reachable from the terminal)`;
	}

	function renderEmpty() {
		const missing = runner.missingKey(cli);
		$messages.replaceChildren(
			<div className="cli-empty">
				<span className={`cli-badge large kite-cli-${cli.id}`} />
				<strong>{cli.name}</strong>
				<p>{cli.description}</p>
				<p className="cli-note">
					Runs in Alpine inside the open folder. Each reply may edit files and
					run commands there.
				</p>
				{credentialNote()}
				<button
					type="button"
					className="cli-key secondary"
					onclick={openInTerminal}
				>
					Open full screen in terminal
				</button>
				{missing && (
					<button
						type="button"
						className="cli-key"
						onclick={() => askKey(missing)}
					>
						Add API key
					</button>
				)}
			</div>,
		);
	}

	async function send() {
		if (state.busy) {
			stopRun();
			return;
		}
		const prompt = $input.value.trim();
		if (!prompt) return;
		const missing = runner.missingKey(cli);
		if (missing) {
			await askKey(missing);
			if (runner.missingKey(cli)) return;
		}
		if (!(await acceptPolicy())) return;
		if (!state.turns) $messages.replaceChildren();
		$input.value = "";
		autosize();
		$messages.append(<div className="cli-msg user">{prompt}</div>);
		const $output = <pre className="cli-output" />;
		const $reply = (
			<div className="cli-msg reply running">
				<span className="cli-status">Working…</span>
				{$output}
			</div>
		);
		$messages.append($reply);
		scroll();
		setBusy(true);
		try {
			const workspace = await askWorkspace();
			const {
				id,
				done,
				opened = [],
			} = await runner.run(cli, prompt, {
				cwd: runner.projectPath(workspace),
				resume: state.turns > 0,
				onOutput(text) {
					$output.textContent += text;
					scroll();
				},
			});
			state.runId = id;
			const code = await done;
			for (const result of await Promise.all(opened)) {
				$output.textContent += `\nKite: ${result.message}`;
			}
			// Only a finished run leaves a session the CLI can continue.
			if (code === 0) state.turns++;
			$reply.classList.remove("running");
			$reply.querySelector(".cli-status").textContent =
				code === 0 ? "Done" : `Exited with code ${code}`;
			if (!$output.textContent.trim()) $output.textContent = "(no output)";
		} catch (error) {
			$reply.classList.remove("running");
			$reply.classList.add("error");
			$reply.querySelector(".cli-status").textContent =
				error?.message || String(error);
		} finally {
			state.runId = null;
			setBusy(false);
			scroll();
		}
	}

	/** The first chat with a CLI asks once what it may do on its own. */
	async function acceptPolicy() {
		const key = `kite.agentCli.policy.${cli.id}`;
		if (localStorage.getItem(key) === cli.policy) return true;
		const ok = await confirm(
			`${cli.name} works on its own`,
			`${cli.policy} It works in ${runnerFolder()}. Kite's approval setting does not apply to it. Continue?`,
		);
		if (ok) localStorage.setItem(key, cli.policy);
		return ok;
	}

	function runnerFolder() {
		return $folder.textContent || "the open project";
	}

	function stopRun() {
		if (state.runId) runner.stop(state.runId);
	}

	function reset() {
		stopRun();
		state.turns = 0;
		renderEmpty();
	}

	function setBusy(busy) {
		state.busy = busy;
		$send.className = `cli-send icon ${busy ? "stop" : "arrow_upward"}`;
	}

	function onKey(event) {
		if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			send();
		}
	}

	function autosize() {
		$input.style.height = "auto";
		$input.style.height = `${Math.min($input.scrollHeight, 160)}px`;
	}

	function scroll() {
		$messages.scrollTop = $messages.scrollHeight;
	}
}
