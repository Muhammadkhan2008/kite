import vault from "devTools/vault";
import github from "./github";
import MACHINES, { filesFor, outputOf } from "./machines";
import { repositoryOf, sendTo } from "./snapshot";

/** Between two looks at GitHub; a token may ask 5000 times in an hour. */
const LOOK_MS = 8000;
/** A machine can take a while to be free, also when the command is quick. */
const QUEUE_MINUTES = 15;

/**
 * Runs a command on GitHub's machines, in the user's own repository.
 * @param {{url: string, name: string, terminalPath: string}} workspace
 * @param {{machines: string[], command: string, minutes: number}} job
 * @param {{signal?: AbortSignal, onProgress?: (text: string) => void}} [options]
 * @returns {Promise<{repo: string, left: string[], page: string, results: Array<{name: string, state: string, code: number|null, text: string}>}>}
 * left: files that look secret and were not sent
 */
export default async function cloudRun(
	workspace,
	{ machines, command, minutes },
	{ signal, onProgress = () => {} } = {},
) {
	const token = vault.getToken("github");
	if (!token) {
		throw new Error(
			'Nothing was run: Kite has no GitHub token. Ask the user to save one in Dev Tools › Tokens › GitHub, with the scopes "repo" and "workflow", and to sign in there.',
		);
	}
	const repository = await repositoryOf(workspace);
	const { repo, folder, secrets } = repository;
	const api = github(repo, token);
	const branch = `kite-cloud/${Date.now().toString(36)}`;
	const files = filesFor({ machines, command, minutes, folder });
	onProgress(`Sending the project to ${repo}, branch ${branch}\n`);
	stopIf(signal);
	await sendTo(repository, branch, files);
	let run;
	let isDone = false;
	try {
		const until = Date.now() + (minutes + QUEUE_MINUTES) * 60_000;
		const seen = new Map();
		while (!isDone) {
			await pause(LOOK_MS, signal);
			run ??= await api.runOf(branch);
			const jobs = run ? await api.jobsOf(run.id) : [];
			for (const { name, status, conclusion } of jobs) {
				const state = conclusion || status.replace("_", " ");
				if (seen.get(name) !== state) onProgress(`${name}: ${state}\n`);
				seen.set(name, state);
			}
			isDone =
				jobs.length > 0 && jobs.every((job) => job.status === "completed");
			if (isDone) {
				const results = await Promise.all(
					jobs.map((job) => resultOf(api, job)),
				);
				return { repo, left: secrets, page: run.html_url, results };
			}
			if (Date.now() > until) {
				throw new Error(
					run
						? `GitHub's machines did not finish in time: ${run.html_url}`
						: `GitHub did not start the run. Actions may be off, or not paid for, in ${repo}.`,
				);
			}
		}
	} finally {
		// A stop from the user must not leave a paid machine or a branch behind.
		if (run && !isDone) await api.stop(run.id).catch(console.error);
		await api.removeBranch(branch).catch(console.error);
	}
}

/** The machines a request names, without what GitHub does not have. */
export function machinesIn(wanted) {
	const list = [wanted].flat().map((name) => String(name).toLowerCase());
	const unknown = list.filter((name) => !MACHINES[name]);
	if (!list.length || unknown.length) {
		throw new Error(`Machines are: ${Object.keys(MACHINES).join(", ")}`);
	}
	return [...new Set(list)];
}

async function resultOf(api, { id, name, conclusion }) {
	const log = await api
		.logOf(id)
		.catch((error) => `(no log: ${error.message})`);
	return { name, state: conclusion, ...outputOf(log) };
}

function stopIf(signal) {
	if (!signal?.aborted) return;
	throw Object.assign(new Error("Stopped"), { name: "AbortError" });
}

async function pause(time, signal) {
	await new Promise((resolve) => {
		const timer = setTimeout(resolve, time);
		signal?.addEventListener("abort", () => {
			clearTimeout(timer);
			resolve();
		});
	});
	stopIf(signal);
}
