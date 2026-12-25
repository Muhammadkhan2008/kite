import { isSecretPath } from "agent/secrets";
import { namesOf, overview, run } from "git/repo";
import { git } from "git/shell";
import { quote } from "lib/alpine";

const GITHUB = /github\.com(?::\d+)?[/:]([\w-]+)\/([\w.-]+?)(?:\.git)?\/*$/;
const INDEX = "kite-cloud-index";

/**
 * The project's repository on GitHub, and what is different from the last commit.
 * @param {{name: string, terminalPath: string}} workspace
 */
export async function repositoryOf(workspace) {
	const state = await overview(workspace.terminalPath);
	const address = state
		? await run(state.root, `${git("remote", "get-url", "origin")} || true`)
		: "";
	const [, owner, name] = GITHUB.exec(address.trim()) || [];
	if (!owner) {
		throw new Error(
			`Nothing was run: "${workspace.name}" is not linked to a repository on GitHub. Its machines run a project that is in the user's own repository. Ask the user to put it on GitHub first (Source control › Push, or gh repo create).`,
		);
	}
	const changed = [...state.changes, ...state.staged].flatMap(namesOf);
	return {
		repo: `${owner}/${name}`,
		root: state.root,
		folder: state.prefix,
		secrets: [...new Set(changed.filter(isSecretPath))],
	};
}

/**
 * Sends the project as it is now, saved or committed or not, to a branch of
 * its own. The user's branches, index and files stay as they are.
 * Other workflows are left out: a push must not start the user's deploy.
 * @param {{root: string, secrets: string[]}} repository
 * @param {string} branch
 * @param {Record<string, string>} files more files for this branch
 */
export async function sendTo({ root, secrets }, branch, files) {
	const added = Object.entries(files).map(
		([path, text]) =>
			`${git("update-index", "--add", "--cacheinfo")} "100644,$(printf %s ${quote(text)} | ${git("hash-object", "-w", "--stdin")}),"${quote(path)}`,
	);
	await run(
		root,
		[
			`D=$(${git("rev-parse", "--absolute-git-dir")})`,
			`export GIT_INDEX_FILE="$D/${INDEX}"`,
			`{ rm -f "$GIT_INDEX_FILE"; cp "$D/index" "$GIT_INDEX_FILE" 2>/dev/null; true; }`,
			git("add", "-A"),
			...(secrets.length ? [git("reset", "-q", "--", ...secrets)] : []),
			git("rm", "-rq", "--cached", "--ignore-unmatch", ".github/workflows"),
			...added,
			`T2=$(${git("write-tree")})`,
			// Commits the user has not pushed yet stay on the phone.
			`P=$(${git("rev-parse", "-q", "--verify", "@{upstream}")} 2>/dev/null || true)`,
			`export GIT_AUTHOR_NAME=Kite GIT_AUTHOR_EMAIL=kite@localhost GIT_COMMITTER_NAME=Kite GIT_COMMITTER_EMAIL=kite@localhost`,
			`C=$(${git("commit-tree", "-m", "Kite cloud run")} \${P:+-p "$P"} "$T2")`,
			`timeout 180 ${git("push", "-q", "--no-verify", "origin")} "$C:refs/heads/${branch}"`,
		].join(" && ") +
			// Git notes a pushed branch, which would then show in the user's list.
			`; code=$?; rm -f "$GIT_INDEX_FILE"; ${git("for-each-ref", "--format=delete %(refname)", `refs/remotes/*/${branch}`)} | ${git("update-ref", "--stdin")}; (exit $code)`,
	);
}
