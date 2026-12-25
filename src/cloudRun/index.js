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
 * @returns {Promise<{repo: string, left: string[], kept: string, page: string, results: Array<{name: string, state: string, code: number|null, text: string}>}>}
 * left: files that look secret and were not sent; kept: the branch, when GitHub did not remove it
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
	const answer = { repo, left: secrets, kept: "", page: "", results: [] };
	let run;
	let isDone = false;
	try {
		const until = Date.now() + (minutes + QUEUE_MINUTES) * 60_000;
		const seen = new Map();
		let jobs = [];
		while (!isDone && Date.now() < until) {
			await pause(LOOK_MS, signal);
			run ??= await api.runOf(branch);
			if (!run) continue;
			jobs = await api.jobsOf(run.id);
			for (const job of jobs) {
				const state = stateOf(job);
				if (seen.get(job.name) !== state) onProgress(`${job.name}: ${state}\n`);
				seen.set(job.name, state);
			}
			isDone = jobs.length > 0 && jobs.every(isOver);
		}
		if (!run) {
			throw new Error(
				`GitHub did not start the run. Actions may be off, or not paid for, in ${repo}.`,
			);
		}
		answer.page = run.html_url;
		// One machine that never got free does not cost the others their result.
		answer.results = await Promise.all(jobs.map((job) => resultOf(api, job)));
		return answer;
	} finally {
		// A stop from the user must not leave a paid machine or a branch behind.
		if (run && !isDone) await api.stop(run.id).catch(console.error);
		await api.removeBranch(branch).catch((error) => {
			console.error(error);
			answer.kept = branch;
		});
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

async function resultOf(api, job) {
	const { id, name } = job;
	if (!isOver(job)) return { name, state: stateOf(job), code: null, text: "" };
	const log = await api
		.logOf(id)
		.catch((error) => `(no log: ${error.message})`);
	return { name, state: stateOf(job), ...outputOf(log) };
}

function isOver({ status }) {
	return status === "completed";
}

function stateOf({ status, conclusion }) {
	return conclusion || status.replace("_", " ");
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
