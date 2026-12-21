import agentCli from "agentCli";
import cliDetail from "agentCli/detail";
import toast from "components/toast";
import confirm from "dialogs/confirm";
import helpers from "utils/helpers";

const installing = new Map();

/**
 * Store rows for the agent CLIs. Installing runs in the background in
 * Alpine; when it finishes the CLI gets its own chat in the sidebar.
 * @param {(...fields: string[]) => boolean} matches
 */
export default function cliItems(matches) {
	return agentCli.clis
		.filter((cli) =>
			matches(cli.name, cli.vendor, cli.description, "agent cli"),
		)
		.map(CliItem);
}

function CliItem(cli) {
	const $log = <small className="ext-log" />;
	const $action = <button type="button" className="ext-action" />;
	const $row = (
		<div className="ext-item ext-cli" onclick={showDetail}>
			<span className={`ext-icon cli-badge kite-cli-${cli.id}`} />
			<div className="ext-text">
				<strong>{cli.name}</strong>
				<span>{cli.description}</span>
				<small>{`${cli.vendor} · Official CLI`}</small>
				{$log}
			</div>
			{$action}
		</div>
	);
	render();
	return $row;

	function render() {
		const job = installing.get(cli.id);
		const ready = agentCli.runner.isInstalled(cli);
		$action.disabled = !!job;
		$action.textContent = job ? "Installing" : ready ? "Open" : "Install";
		$action.classList.toggle("secondary", ready && !job);
		$action.onclick = (event) => {
			event.stopPropagation();
			if (ready) openCli();
			else install();
		};
		$row.oncontextmenu = ready ? remove : null;
		$log.textContent =
			job?.line || (ready ? "Installed · tap for options" : "");
	}

	function showDetail() {
		cliDetail(cli, {
			install,
			open: openCli,
			terminal: () => agentCli.openTerminal(cli),
			remove: () => remove(),
			busy: () => installing.get(cli.id)?.line || "",
		});
	}

	function openCli() {
		agentCli.open(cli);
	}

	async function install() {
		const job = { line: "Starting…" };
		installing.set(cli.id, job);
		render();
		try {
			await agentCli.runner.install(cli, (line) => {
				job.line = line.slice(0, 120);
				render();
			});
			toast(`${cli.name} is ready. Its chat is open in the sidebar.`);
			agentCli.open(cli);
		} catch (error) {
			console.error(error);
			toast(helpers.errorMessage(error));
		} finally {
			installing.delete(cli.id);
			render();
		}
	}

	async function remove(event) {
		event?.preventDefault();
		if (!(await confirm(cli.name, `Remove ${cli.name} from Alpine?`))) return;
		try {
			await agentCli.runner.uninstall(cli, () => {});
			toast(`${cli.name} removed`);
		} catch (error) {
			toast(helpers.errorMessage(error));
		}
		render();
	}
}
