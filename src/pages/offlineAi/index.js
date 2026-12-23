import "./style.scss";
import aiConfig from "ai/config";
import ollama, { OFFLINE_MODELS } from "ai/ollama";
import Page from "components/page";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import actionStack from "lib/actionStack";
import platform from "lib/platform";
import helpers from "utils/helpers";
import modelCard from "./modelCard";

/** Background jobs survive closing the page, so reopening shows progress. */
const jobs = new Map();
/** The page that is open now, which may not be the one that began a job. */
let shown = null;
let installLog = "";
let installing = false;

/**
 * Offline AI: install Ollama, download a model and use it with no internet.
 * Everything runs in the background; nothing needs the terminal.
 */
export default function offlineAi() {
	const page = Page("Offline AI");
	const $status = <section className="oa-status" />;
	const $models = <section className="oa-models" />;
	const view = {
		checking: true,
		installed: false,
		running: false,
		downloaded: [],
	};

	page.body = (
		<main className="main scroll offline-ai">
			<header className="oa-hero">
				<span className="icon brain" aria-hidden="true" />
				<div>
					<h1>AI without internet</h1>
					<p>
						Download a small model once. After that the agent and Ask mode run
						on this phone, even in airplane mode.
					</p>
				</div>
			</header>
			{$status}
			<h2 className="oa-title">Models</h2>
			{$models}
			<button type="button" className="oa-link" onclick={downloadOther}>
				Download another model from ollama.com…
			</button>
			<p className="oa-note">
				Phones with 6 GB RAM or more run 3B models well. Smaller phones should
				pick a 1B–1.5B model. Replies are slower than cloud models.
			</p>
		</main>
	);

	actionStack.push({ id: "offline-ai", action: page.hide });
	page.onhide = () => {
		shown = null;
		actionStack.remove("offline-ai");
	};
	app.append(page);
	shown = { render, refresh };
	render();
	refresh();
	return page;

	async function refresh() {
		if (!platform.localExecution) {
			$status.replaceChildren(
				<p className="oa-warning">
					Offline AI needs the Alpine terminal, which this device does not have.
				</p>,
			);
			return;
		}
		view.checking = true;
		view.running = await ollama.isRunning();
		// It works now, so why it failed before is no news.
		if (view.running && !installing) installLog = "";
		view.installed = view.running || (await ollama.isInstalled());
		view.downloaded = view.installed
			? (await ollama.models().catch(() => [])).map((model) => model.name)
			: [];
		view.checking = false;
		render();
	}

	function render() {
		$status.replaceChildren(...statusCard());
		const models = [...OFFLINE_MODELS];
		for (const id of [...jobs.keys(), ...view.downloaded]) {
			if (models.some((model) => sameModel(model.id, id))) continue;
			models.push({ id, name: id, note: jobs.has(id) ? "" : "Downloaded" });
		}
		$models.replaceChildren(
			...models.map((model) => modelCard(model, cardState(model))),
		);
	}

	function cardState(model) {
		return {
			job: jobs.get(model.id),
			have: view.downloaded.some((name) => sameModel(model.id, name)),
			active: isInUse(model.id),
			onUse: () => use(model.id),
			onDownload: () => download(model.id),
			onRemove: () => removeModel(model.id),
		};
	}

	function statusCard() {
		const label = installing
			? "Installing…"
			: view.checking
				? "Checking…"
				: view.running
					? "Running"
					: view.installed
						? "Installed · stopped"
						: "Not installed";
		const button =
			installing || view.checking ? null : !view.installed ? (
				<button type="button" className="oa-btn primary" onclick={install}>
					Install Ollama
				</button>
			) : view.running ? (
				<button type="button" className="oa-btn" onclick={stopServer}>
					Stop
				</button>
			) : (
				<button type="button" className="oa-btn primary" onclick={startServer}>
					Start
				</button>
			);
		return [
			<div className="oa-row">
				<span className={`oa-dot${view.running ? " on" : ""}`} />
				<div className="oa-text">
					<strong>Ollama</strong>
					<small>{label}</small>
				</div>
				{button}
			</div>,
			installing || installLog ? (
				<small className="oa-log">{installLog}</small>
			) : (
				""
			),
		];
	}

	async function install() {
		const free = await ollama.freeSpace();
		const ok = await confirm(
			"Download Ollama?",
			`Ollama is about 40 MB from Alpine Linux, then each model is 0.8–2 GB.${free ? ` Free space: ${free}.` : ""} Nothing else is downloaded until you pick a model.`,
		);
		if (!ok) return;
		installing = true;
		const say = (line) => {
			installLog = line.slice(0, 140);
			shown?.render();
		};
		say("Preparing Alpine…");
		try {
			await ollama.install(say);
			await ollama.ensureRunning(say);
			installLog = "";
			toast("Ollama is ready. Download a model below.");
		} catch (error) {
			installLog = helpers.errorMessage(error);
		} finally {
			installing = false;
			await shown?.refresh();
		}
	}

	async function startServer() {
		try {
			toast("Starting Ollama…");
			await ollama.ensureRunning();
		} catch (error) {
			toast(helpers.errorMessage(error));
		}
		await refresh();
	}

	async function stopServer() {
		const { external } = await ollama.stopServer();
		if (external) {
			toast(
				"This Ollama was started outside Kite. Stop it where you started it.",
			);
		}
		await refresh();
	}

	async function download(id) {
		if (!view.installed) {
			toast("Install Ollama first");
			return;
		}
		if ([...jobs.keys()].some((other) => sameModel(other, id))) return;
		const controller = new AbortController();
		const job = {
			progress: 0,
			status: "Starting…",
			abort: () => controller.abort(),
		};
		jobs.set(id, job);
		render();
		try {
			await ollama.pull(
				id,
				(progress, status) => {
					if (progress !== null) job.progress = progress;
					job.status =
						progress !== null
							? `${Math.round(job.progress * 100)}% · ${status}`
							: status;
					job.show?.();
				},
				controller.signal,
			);
			jobs.delete(id);
			await shown?.refresh();
			if (
				await confirm("Model ready", `Use ${id} for Kite AI now?`, false, {
					aboveOverlay: true,
				})
			) {
				await use(id);
			}
		} catch (error) {
			jobs.delete(id);
			toast(
				controller.signal.aborted
					? "Download cancelled"
					: helpers.errorMessage(error),
			);
			await shown?.refresh();
		}
	}

	async function downloadOther() {
		const id = (
			await prompt("Model from ollama.com", "", "text", {
				placeholder: "e.g. phi3:mini or deepseek-r1:1.5b",
			})
		)?.trim();
		if (id && /^[\w.:/-]+$/.test(id)) await download(id);
		else if (id) toast("Use a model tag like phi3:mini");
	}

	async function use(id) {
		const settings = aiConfig.value;
		await aiConfig.update({
			enabled: true,
			provider: "ollama",
			models: { ...settings.models, ollama: id },
		});
		toast(`Kite AI now uses ${id} offline`);
		shown?.render();
	}

	async function removeModel(id) {
		if (!(await confirm("Delete model", `Delete ${id} from this phone?`))) {
			return;
		}
		const wasInUse = isInUse(id);
		try {
			await ollama.remove(id);
		} catch (error) {
			toast(helpers.errorMessage(error));
			await refresh();
			return;
		}
		await refresh();
		if (!wasInUse) return;
		if (view.downloaded.length) await use(view.downloaded[0]);
		else toast("Kite AI used this model. Choose another one in AI settings.");
	}
}

function isInUse(id) {
	return (
		aiConfig.activeProvider().id === "ollama" &&
		sameModel(aiConfig.activeModel(), id)
	);
}

/** "llama3.2:1b" and "llama3.2:1b:latest" name the same model. */
function sameModel(a, b) {
	const strip = (name) => String(name || "").replace(/:latest$/, "");
	return strip(a) === strip(b);
}
