import {
	flag,
	maybe,
	name,
	num,
	oneOf,
	option,
	path,
	paths,
	raw,
	sh,
	text,
	tool,
} from "./kit";

const REPO = maybe(name("Another repository, as owner/name"));
const gh = (toolName, description, params, command, words = "") =>
	tool(
		toolName,
		description,
		{ ...params, repo: REPO },
		(args) =>
			sh`GH_PROMPT_DISABLED=1 gh ${command(args)} ${option("-R", args.repo)}`,
		{ needs: "gh", timeout: 300, words: `github ${words}` },
	);
const NUMBER = num("Its number");

export default [
	tool(
		"github_login_check",
		"Whether the GitHub program is logged in",
		{},
		() => sh`gh auth status`,
		{ needs: "gh" },
	),
	tool(
		"github_repo_create",
		"Make a GitHub repository from this project and send it there. Private unless public is true",
		{ repo: name("Its name"), public: maybe(flag("Everybody can see it")) },
		(args) =>
			sh`GH_PROMPT_DISABLED=1 gh repo create ${args.repo} ${raw(args.public ? "--public" : "--private")} --source . --push`,
		{ needs: "gh", timeout: 300 },
	),
	gh(
		"github_issues",
		"Issues of the repository",
		{
			state: oneOf(["open", "closed", "all"], "Which", "open"),
			query: maybe(text("Words to look for")),
		},
		({ state, query }) =>
			sh`issue list --state ${state} ${option("--search", query)}`,
		"bugs",
	),
	gh(
		"github_issue",
		"One issue with its comments",
		{ number: NUMBER },
		({ number }) => sh`issue view ${number} --comments`,
	),
	gh(
		"github_issue_create",
		"Write a new issue",
		{ title: text("Title"), body: text("Text") },
		({ title, body }) => sh`issue create --title ${title} --body ${body}`,
		"bug report",
	),
	gh(
		"github_issue_comment",
		"Answer an issue",
		{ number: NUMBER, body: text("Text") },
		({ number, body }) => sh`issue comment ${number} --body ${body}`,
	),
	gh(
		"github_issue_close",
		"Close an issue",
		{ number: NUMBER },
		({ number }) => sh`issue close ${number}`,
	),
	gh(
		"github_pulls",
		"Pull requests of the repository",
		{ state: oneOf(["open", "closed", "merged", "all"], "Which", "open") },
		({ state }) => sh`pr list --state ${state}`,
		"pr",
	),
	gh(
		"github_pull",
		"One pull request with its comments",
		{ number: NUMBER },
		({ number }) => sh`pr view ${number} --comments`,
		"pr review",
	),
	gh(
		"github_pull_diff",
		"Changes of a pull request",
		{ number: NUMBER },
		({ number }) => sh`pr diff ${number}`,
		"pr review",
	),
	gh(
		"github_pull_checks",
		"Whether the checks of a pull request passed",
		{ number: NUMBER },
		({ number }) => sh`pr checks ${number}`,
		"pr ci",
	),
	gh(
		"github_pull_create",
		"Ask to merge this branch",
		{
			title: text("Title"),
			body: text("What changed and why"),
			base: maybe(name("Branch it goes to")),
			draft: maybe(flag("Not ready yet")),
		},
		({ title, body, base, draft }) =>
			sh`pr create --title ${title} --body ${body} ${option("--base", base)} ${option("--draft", draft)}`,
		"pr",
	),
	gh(
		"github_pull_merge",
		"Merge a pull request",
		{
			number: NUMBER,
			how: oneOf(["merge", "squash", "rebase"], "How", "squash"),
		},
		({ number, how }) => sh`pr merge ${number} ${`--${how}`}`,
		"pr",
	),
	tool(
		"github_pull_checkout",
		"Get the branch of a pull request",
		{ number: NUMBER },
		({ number }) => sh`gh pr checkout ${number}`,
		{ needs: "gh", words: "pr" },
	),
	gh(
		"github_runs",
		"Newest runs of GitHub Actions",
		{ count: num("How many", 15) },
		({ count }) => sh`run list -L ${count}`,
		"ci actions workflow",
	),
	gh(
		"github_run_log",
		"Why a run of GitHub Actions failed",
		{ run: num("Id of the run") },
		({ run }) => sh`run view ${run} --log-failed`,
		"ci actions workflow error",
	),
	gh(
		"github_run_again",
		"Run the failed jobs of a run again",
		{ run: num("Id of the run") },
		({ run }) => sh`run rerun ${run} --failed`,
		"ci actions workflow",
	),
	gh(
		"github_workflow_start",
		"Start a workflow by hand",
		{ workflow: name("Its file name"), branch: name("Branch", "main") },
		({ workflow, branch }) => sh`workflow run ${workflow} --ref ${branch}`,
		"ci actions",
	),
	gh(
		"github_releases",
		"Releases of the repository",
		{},
		() => sh`release list`,
	),
	gh(
		"github_release_create",
		"Publish a release with files",
		{
			tag: name("Version, like v1.0.0"),
			notes: text("What is new"),
			files: maybe(paths("Files to attach")),
		},
		({ tag, notes, files }) =>
			sh`release create ${tag} --title ${tag} --notes ${notes} ${files}`,
		"publish",
	),
	tool(
		"github_search_code",
		"Find code on GitHub",
		{
			query: text("What to look for"),
			language: maybe(name("Only this language")),
		},
		({ query, language }) =>
			sh`gh search code ${option("--language", language)} -- ${query}`,
		{ needs: "gh" },
	),
	tool(
		"github_search_repos",
		"Find repositories on GitHub",
		{ query: text("What to look for") },
		({ query }) => sh`gh search repos --sort stars -L 20 -- ${query}`,
		{ needs: "gh", words: "project library" },
	),
	tool(
		"github_file",
		"A file of any repository on GitHub",
		{
			repo: name("As owner/name"),
			file: name("Path of the file"),
			branch: maybe(name("Branch or commit")),
		},
		({ repo, file, branch }) =>
			sh`gh api -H 'Accept: application/vnd.github.raw' ${`repos/${repo}/contents/${file.split("/").map(encodeURIComponent).join("/")}${branch ? `?ref=${encodeURIComponent(branch)}` : ""}`} | head -c 60000`,
		{ needs: "gh", words: "read source" },
	),
	tool(
		"github_download_release",
		"Download the files of a release",
		{
			repo: name("As owner/name"),
			files: text("Which, like *.apk", "*"),
			folder: path("Where they go", "downloads"),
		},
		({ repo, files, folder }) =>
			sh`gh release download -R ${repo} -p ${files} -D ${folder} && ls -l ${folder}`,
		{ needs: "gh", timeout: 600 },
	),
];
