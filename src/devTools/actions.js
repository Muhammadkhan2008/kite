import aiConfig from "ai/config";
import { projectPathInTerminal } from "builtins/terminalRunner";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import {
	docker,
	github,
	installPackages,
	OLLAMA_MODELS,
	ollama,
	POPULAR_PACKAGES,
	parseRepo,
	parseServer,
	quote,
	ssh,
} from "./scripts";
import vault, { TOKEN_KINDS } from "./vault";

/**
 * What the Dev Tools buttons do. Each action builds a script and hands it to
 * `run`, which types it into the terminal panel.
 * @param {(script: string) => Promise<unknown>} run
 */
export default function createActions(run) {
	return {
		githubLogin,
		githubClone,
		githubIdentity,
		githubStatus: () => run(github.status()),
		githubRepos: () => run(github.repos()),
		dockerInstall: () => run(docker.install()),
		dockerLogin,
		dockerServer,
		ollamaInstall: () => run(ollama.serve()),
		ollamaPull,
		ollamaStop: () => run(ollama.stop()),
		useOllamaInKite,
		sshKey: () => run(ssh.keygen()),
		addServer,
		serverMenu,
		editToken,
		installAnything,
		searchPackages,
	};

	async function searchPackages() {
		const query = await prompt("Search packages", "", "text", {
			placeholder: "e.g. ffmpeg",
		});
		const words = String(query || "")
			.split(/\s+/)
			.filter((word) => /^[\w.+-]+$/.test(word));
		if (!words.length) return;
		await run(`apk update -q; apk search -v ${words.join(" ")} | head -40`);
	}

	async function installAnything() {
		const choice = await select("Install", [
			["custom", "Type a package or command…", "search"],
			...POPULAR_PACKAGES.map(([label, pkgs]) => [pkgs, label, "add"]),
		]);
		if (!choice) return;
		const names =
			choice === "custom"
				? await prompt("Package or command", "", "text", {
						placeholder: "e.g. ffmpeg, python3, gcc",
					})
				: choice;
		const script = installPackages(names);
		if (!script) {
			if (names) toast("Use package names like ffmpeg or python3");
			return;
		}
		await run(script);
	}

	async function githubLogin() {
		if (!vault.hasToken("github") && !(await editToken("github"))) return;
		await run(github.login(await vault.writeTokenFile("github")));
	}

	async function githubClone() {
		const input = await prompt("Repository", "", "text", {
			placeholder: "owner/repo or GitHub URL",
		});
		if (input === null || input === undefined) return;
		const repo = parseRepo(input);
		if (!repo) {
			toast("Use owner/repo, for example torvalds/linux");
			return;
		}
		const folder = projectPathInTerminal() || "/sdcard";
		const dir = repo.split("/")[1];
		await run(
			`cd ${quote(folder)} && ${github.clone(repo)} && echo ${quote(`Open it with: kite ${folder}/${dir}`)}`,
		);
	}

	async function githubIdentity() {
		const name = await prompt("Git name", "", "text", {
			placeholder: "Name on your commits",
		});
		if (!name) return;
		const email = await prompt("Git email", "", "email", {
			placeholder: "Email on your commits",
		});
		if (!email) return;
		await run(github.identity(name, email));
	}

	async function dockerLogin() {
		if (!vault.hasToken("docker") && !(await editToken("docker"))) return;
		const user = vault.tokenUser("docker");
		if (!user) {
			toast("Add your Docker Hub username with the token");
			await editToken("docker");
			return;
		}
		await run(docker.login(await vault.writeTokenFile("docker"), user));
	}

	async function dockerServer() {
		const list = vault.servers();
		if (!list.length) {
			toast("Add a VPS first. Docker runs on the server, not on the phone.");
			await addServer();
			return;
		}
		const name = await select("Run Docker on", [
			...list.map((server) => [
				server.name,
				`${server.name} · ${server.user}@${server.host}`,
				"laptop_chromebook",
			]),
			["local", "Stop using a server", "close"],
		]);
		if (!name) return;
		if (name === "local") {
			await run(docker.local());
			return;
		}
		await run(docker.useServer(list.find((server) => server.name === name)));
	}

	async function ollamaPull() {
		const model = await select(
			"Download a model",
			[
				...OLLAMA_MODELS.map((item) => ({
					value: item.id,
					text: item.id,
					subText: item.note,
				})),
				{
					value: "custom",
					text: "Other model…",
					subText: "Any ollama.com tag",
				},
			],
			{ textTransform: false },
		);
		if (!model) return;
		const id =
			model === "custom"
				? (
						await prompt("Model tag", "", "text", { placeholder: "phi3:mini" })
					)?.trim()
				: model;
		if (!id) return;
		localStorage.setItem("kite.devTools.ollamaModel", id);
		await run(ollama.pull(id));
	}

	async function useOllamaInKite() {
		const model =
			localStorage.getItem("kite.devTools.ollamaModel") || OLLAMA_MODELS[0].id;
		const settings = aiConfig.value;
		await aiConfig.update({
			enabled: true,
			provider: "ollama",
			models: { ...settings.models, ollama: model },
		});
		toast(`Kite AI now uses Ollama · ${model}`);
	}

	async function addServer() {
		const target = await prompt("Server", "", "text", {
			placeholder: "user@host or user@host:port",
		});
		if (target === null || target === undefined) return false;
		const server = parseServer(target);
		if (!server) {
			toast("Use user@host, for example root@203.0.113.5");
			return false;
		}
		const name =
			(await prompt("Name", server.host, "text", { placeholder: "My VPS" }))
				?.trim()
				.slice(0, 30) || server.host;
		vault.saveServer({ name, ...server });
		toast(`${name} saved`);
		return true;
	}

	async function serverMenu(server) {
		const choice = await select(server.name, [
			["connect", "Connect (SSH)", "terminal"],
			["copy-id", "Copy my SSH key to it", "vpn_key"],
			["docker", "Use for Docker", "laptop_chromebook"],
			["remove", "Remove", "delete"],
		]);
		if (choice === "connect") await run(ssh.connect(server));
		else if (choice === "copy-id") await run(ssh.copyId(server));
		else if (choice === "docker") await run(docker.useServer(server));
		else if (
			choice === "remove" &&
			(await confirm("Remove server", `Remove ${server.name}?`))
		) {
			vault.removeServer(server.name);
		}
	}

	/** @returns {Promise<boolean>} true when a token is saved */
	async function editToken(kind) {
		const info = TOKEN_KINDS.find((item) => item.id === kind);
		if (!info) return false;
		const token = await prompt(
			`${info.name} token (leave empty to remove)`,
			"",
			"text",
			{ placeholder: info.hint },
		);
		if (token === null || token === undefined) return false;
		let user = vault.tokenUser(kind);
		if (token.trim() && info.needsUser) {
			user =
				(await prompt(`${info.name} username`, user, "text"))?.trim() || "";
		}
		vault.setToken(kind, token, user);
		toast(token.trim() ? `${info.name} token saved on this device` : "Removed");
		return !!token.trim();
	}
}
