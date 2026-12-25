const API = "https://api.github.com";

/**
 * Asks GitHub about one repository with the user's token.
 * @param {string} repo owner/name
 * @param {string} token
 */
export default function github(repo, token) {
	const ask = async (path, method = "get") => {
		const answer = await follow(`${API}/repos/${repo}/${path}`, method, token);
		if (answer.status >= 400) throw refusal(answer, repo);
		return answer;
	};
	const list = async (path) => JSON.parse((await ask(path)).text);
	return {
		runOf: async (branch) =>
			(await list(`actions/runs?branch=${encodeURIComponent(branch)}`))
				.workflow_runs[0],
		jobsOf: async (run) => (await list(`actions/runs/${run}/jobs`)).jobs,
		stop: (run) => ask(`actions/runs/${run}/cancel`, "post"),
		removeBranch: (branch) => ask(`git/refs/heads/${branch}`, "delete"),
		logOf: async (job) => (await ask(`actions/jobs/${job}/logs`)).text,
	};
}

/**
 * GitHub sends on to a repository's new name, and to another server for logs.
 * That server must not see the token.
 */
async function follow(url, method, token, times = 3) {
	const answer = await request(url, method, token);
	if (!answer.location || !times) return answer;
	const next = new URL(answer.location, url);
	return follow(next.href, method, next.origin === API ? token : "", times - 1);
}

/** @returns {Promise<{status: number, text: string, location: string}>} */
async function request(url, method, token) {
	const headers = token
		? {
				Accept: "application/vnd.github+json",
				Authorization: `Bearer ${token}`,
				"X-GitHub-Api-Version": "2022-11-28",
			}
		: {};
	const native = globalThis.Bridge?.http?.sendRequest;
	if (!native) {
		const answer = await fetch(url, { method, headers, redirect: "manual" });
		return {
			status: answer.status,
			text: await answer.text(),
			location: answer.headers.get("location") || "",
		};
	}
	const answer = await new Promise((resolve, reject) => {
		globalThis.Bridge.http.sendRequest(
			url,
			{
				method,
				headers: { "User-Agent": "Kite", ...headers },
				responseType: "text",
				followRedirect: false,
				timeout: 30,
				...(method === "post" && { data: {}, serializer: "json" }),
			},
			resolve,
			(error) =>
				error?.status > 0
					? resolve(error)
					: reject(new Error(error?.error || "GitHub did not answer")),
		);
	});
	const names = answer.headers || {};
	return {
		status: answer.status,
		text: String(answer.data ?? answer.error ?? ""),
		location: names.location || names.Location || "",
	};
}

function refusal({ status, text }, repo) {
	const why = {
		401: "GitHub did not accept the token. Save a new one in Dev Tools › Tokens.",
		403: `GitHub refused (${messageIn(text)}). The token needs the scopes "repo" and "workflow".`,
		404: `GitHub does not show ${repo} to this token. It needs the scopes "repo" and "workflow".`,
	}[status];
	const error = new Error(why || `GitHub answered ${status}`);
	error.status = status;
	return error;
}

function messageIn(text) {
	try {
		return JSON.parse(text).message;
	} catch {
		return "no reason given";
	}
}
