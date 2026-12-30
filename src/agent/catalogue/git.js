import noFilters from "git/noFilters";
import { PLAIN } from "git/repo";
import { GIT } from "git/shell";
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

const git = raw(GIT);
const plain = raw(PLAIN.join(" "));
/** Programs that the repository's own settings name stay off. */
const READ = { needs: "git", reads: true, before: noFilters(GIT) };
const RUN = { needs: "git" };
const SHORT = raw(`--date=short --pretty='format:%h %ad %an: %s'`);

const look = (toolName, description, params, command, options) =>
	tool(toolName, description, params, command, { ...READ, ...options });
const run = (toolName, description, params, command, options) =>
	tool(toolName, description, params, command, { ...RUN, ...options });

export default [
	look("git_status", "Branch, staged, changed and new files", {}, () =>
		sh`${git} status --short --branch ${plain}`.text.replace(
			/ --no-(ext-diff|textconv)/g,
			"",
		),
	),
	look(
		"git_log",
		"Recent commits of the branch, or of one file",
		{
			count: num("How many", 20),
			path: maybe(path("Only commits that changed this file or folder")),
			branch: maybe(name("Another branch or commit")),
			graph: maybe(flag("Draw the branches")),
		},
		({ count, path, branch, graph }) =>
			sh`${git} log -n ${count} ${SHORT} ${option("--graph", graph)} ${branch} -- ${path}`,
	),
	look(
		"git_file_history",
		"Every commit of one file, also from before it was renamed",
		{ path: path("The file"), count: num("How many", 30) },
		({ path, count }) =>
			sh`${git} log --follow -n ${count} ${SHORT} --stat --no-ext-diff --no-textconv -- ${path}`,
	),
	look(
		"git_show_commit",
		"One commit: author, message and changes",
		{
			commit: name("Commit, tag or branch", "HEAD"),
			only_names: maybe(flag("Only the names of the files")),
		},
		({ commit, only_names }) =>
			sh`${git} show ${plain} ${option("--stat", only_names)} ${commit} --`,
	),
	look(
		"git_diff",
		"Changes that are not staged, that are staged, or since a commit",
		{
			staged: maybe(flag("What the next commit will hold")),
			since: maybe(name("Compare with this commit or branch")),
			path: maybe(path("Only this file or folder")),
		},
		({ staged, since, path }) =>
			sh`${git} diff ${plain} ${option("--cached", staged)} ${since} -- ${path}`,
	),
	look(
		"git_diff_stat",
		"How many lines changed in each file",
		{ since: maybe(name("Compare with this commit or branch")) },
		({ since }) => sh`${git} diff ${plain} --stat ${since} --`,
	),
	look(
		"git_compare_branches",
		"Commits and files that one branch has and another has not",
		{
			base: maybe(name("Branch to compare with. Else main or master")),
			branch: name("The branch", "HEAD"),
		},
		({ base, branch }) =>
			sh`base=${base || raw("$(git rev-parse -q --verify main >/dev/null && echo main || echo master)")}; ${git} log --oneline "$base"..${branch} -- && ${git} diff ${plain} --stat "$base"...${branch} --`,
	),
	look(
		"git_blame",
		"Who changed each line last, and when",
		{
			path: path("The file"),
			from: num("First line", 1),
			to: num("Last line", 100),
		},
		({ path, from, to }) =>
			sh`${git} blame --no-textconv --date=short -L ${`${from},${to}`} -- ${path}`,
	),
	look(
		"git_branches",
		"All branches with their last commit",
		{},
		() =>
			sh`${git} branch --all --sort=-committerdate --format=${"%(HEAD) %(refname:short)  %(committerdate:relative)  %(subject)"}`,
	),
	look(
		"git_tags",
		"Tags, the newest first",
		{ count: num("How many", 30) },
		({ count }) =>
			sh`${git} tag --sort=-creatordate --format=${"%(refname:short)  %(creatordate:short)  %(subject)"} | head -n ${count}`,
	),
	look(
		"git_remotes",
		"Addresses the repository is fetched from and pushed to",
		{},
		() => sh`${git} remote -v | sed -E ${"s#://[^/@]+@#://#"}`,
	),
	look(
		"git_stash_list",
		"Changes put aside with stash",
		{},
		() => sh`${git} stash list`,
	),
	look(
		"git_reflog",
		"Where the branch pointed before: finds lost commits",
		{ count: num("How many", 30) },
		({ count }) => sh`${git} reflog -n ${count} --date=relative`,
	),
	look(
		"git_search_commits",
		"Commits whose message contains a text",
		{ query: text("Text or pattern"), count: num("How many", 30) },
		({ query, count }) =>
			sh`${git} log --all -i -n ${count} ${SHORT} ${option("--grep=", query)} --`,
	),
	look(
		"git_search_history",
		"Commits that added or removed a piece of code",
		{ code: text("The exact code"), count: num("How many", 20) },
		({ code, count }) =>
			sh`${git} log -n ${count} ${SHORT} --no-ext-diff --no-textconv --stat ${option("-S", code)} --`,
		{ words: "when deleted introduced pickaxe" },
	),
	look(
		"git_contributors",
		"People and how many commits each made",
		{},
		() => sh`${git} shortlog -sn HEAD --`,
	),
	look(
		"git_tracked_files",
		"Files that Git keeps track of",
		{ path: maybe(path("Only in this folder")) },
		({ path }) => sh`${git} ls-files -- ${path}`,
	),
	look(
		"git_why_ignored",
		"Which .gitignore rule hides a file",
		{ path: path("The file") },
		({ path }) =>
			sh`${git} --no-literal-pathspecs check-ignore -v -- ${path} || echo "It is not ignored"`,
	),
	look(
		"git_file_at_commit",
		"What a file looked like in another commit or branch",
		{ path: path("The file"), commit: name("Commit or branch", "HEAD") },
		({ path, commit }) => sh`${git} show --no-textconv ${`${commit}:${path}`}`,
	),
	look(
		"git_conflicts",
		"Files with a merge conflict",
		{},
		() => sh`${git} diff --name-only --diff-filter=U ${plain} --`,
	),
	look(
		"git_unpushed",
		"Commits that are not on the server yet",
		{},
		() => sh`${git} log ${SHORT} ${"@{upstream}..HEAD"} --`,
	),
	look(
		"git_worktrees",
		"Other folders of the same repository",
		{},
		() => sh`${git} worktree list`,
	),
	run(
		"git_init",
		"Start a new Git repository in the project",
		{ branch: name("Name of the first branch", "main") },
		({ branch }) => sh`${git} init -b ${branch}`,
	),
	run(
		"git_clone",
		"Copy a repository from the internet into a new folder",
		{
			url: name("Its address"),
			folder: maybe(path("New folder")),
			depth: maybe(num("Only the newest commits, to save time")),
		},
		({ url, folder, depth }) =>
			sh`${git} clone ${option("--depth", depth)} -- ${url} ${folder}`,
		{ timeout: 600 },
	),
	run(
		"git_add",
		"Stage files for the next commit",
		{ paths: paths("Files or folders", ["."]) },
		({ paths }) => sh`${git} add -- ${paths} && ${git} status --short`,
	),
	run(
		"git_unstage",
		"Take files out of the next commit. Their changes stay",
		{ paths: paths("Files or folders", ["."]) },
		({ paths }) => sh`${git} reset -q -- ${paths}; ${git} status --short`,
	),
	run(
		"git_commit",
		"Commit the staged files",
		{
			message: text("Commit message"),
			all: maybe(flag("Stage every changed and new file first")),
		},
		({ message, all }) =>
			sh`${all ? sh`${git} add -A && ` : ""}${git} commit -m ${message}`,
	),
	run(
		"git_amend",
		"Add the staged files to the last commit, or change its message. Not for a commit others already have",
		{ message: maybe(text("New message")) },
		({ message }) =>
			sh`${git} commit --amend ${message ? option("-m", message) : raw("--no-edit")}`,
	),
	run(
		"git_switch",
		"Go to another branch",
		{ branch: name("The branch") },
		({ branch }) => sh`${git} switch ${branch}`,
		{ words: "checkout" },
	),
	run(
		"git_create_branch",
		"Make a new branch and go to it",
		{
			branch: name("New name"),
			from: maybe(name("Branch or commit to start at")),
		},
		({ branch, from }) => sh`${git} switch -c ${branch} ${from}`,
		{ words: "checkout new" },
	),
	run(
		"git_rename_branch",
		"Give the current branch another name",
		{ branch: name("New name") },
		({ branch }) => sh`${git} branch -m ${branch}`,
	),
	run(
		"git_delete_branch",
		"Delete a branch that is merged",
		{ branch: name("The branch") },
		({ branch }) => sh`${git} branch -d ${branch}`,
	),
	run(
		"git_merge",
		"Merge a branch into this one",
		{
			branch: name("The other branch"),
			message: maybe(text("Message of the merge")),
		},
		({ branch, message }) =>
			sh`${git} merge --no-edit ${option("-m", message)} ${branch}`,
	),
	run(
		"git_merge_abort",
		"Give up a merge with conflicts",
		{},
		() => sh`${git} merge --abort`,
	),
	run(
		"git_rebase",
		"Move this branch's commits on top of another branch",
		{ onto: name("The other branch") },
		({ onto }) => sh`${git} rebase ${onto}`,
	),
	run(
		"git_rebase_step",
		"Go on with a rebase after a conflict, skip the commit or give up",
		{ step: oneOf(["continue", "skip", "abort"], "What to do") },
		({ step }) => sh`${git} rebase ${`--${step}`}`,
	),
	run(
		"git_cherry_pick",
		"Copy one commit to this branch",
		{ commit: name("The commit") },
		({ commit }) => sh`${git} cherry-pick ${commit}`,
	),
	run(
		"git_revert",
		"Undo a commit with a new commit",
		{ commit: name("The commit") },
		({ commit }) => sh`${git} revert --no-edit ${commit}`,
	),
	run(
		"git_undo_commit",
		"Undo the last commits but keep their changes staged",
		{ count: num("How many", 1) },
		({ count }) => sh`${git} reset --soft ${`HEAD~${count}`}`,
		{ words: "reset soft" },
	),
	run(
		"git_reset_hard",
		"Go to a commit and THROW AWAY every change since",
		{ commit: name("The commit", "HEAD") },
		({ commit }) => sh`${git} reset --hard ${commit}`,
	),
	run(
		"git_restore",
		"Throw away the changes of some files",
		{
			paths: paths("The files"),
			from: maybe(name("Take them from this commit")),
		},
		({ paths, from }) =>
			sh`${git} restore ${option("--source=", from)} -- ${paths}`,
	),
	run(
		"git_stash_save",
		"Put all changes aside, also new files",
		{ message: maybe(text("A name for it")) },
		({ message }) => sh`${git} stash push -u ${option("-m", message)}`,
	),
	run(
		"git_stash_pop",
		"Bring back changes that were put aside",
		{ number: num("Its number in the list", 0) },
		({ number }) => sh`${git} stash pop ${`stash@{${number}}`}`,
	),
	run(
		"git_stash_drop",
		"Forget changes that were put aside",
		{ number: num("Its number in the list", 0) },
		({ number }) => sh`${git} stash drop ${`stash@{${number}}`}`,
	),
	run(
		"git_fetch",
		"Get news from the server without changing files",
		{ remote: name("Which server", "origin") },
		({ remote }) => sh`${git} fetch --prune --tags ${remote}`,
	),
	run(
		"git_pull",
		"Get the newest commits of this branch",
		{
			rebase: maybe(flag("Put own commits on top instead of merging")),
		},
		({ rebase }) =>
			sh`${git} pull ${raw(rebase ? "--rebase" : "--no-rebase --no-edit")}`,
		{ timeout: 300 },
	),
	run(
		"git_push",
		"Send the commits of this branch to the server",
		{ remote: name("Which server", "origin"), branch: name("Branch", "HEAD") },
		({ remote, branch }) => sh`${git} push -u ${remote} ${branch}`,
		{ timeout: 300 },
	),
	run(
		"git_push_tags",
		"Send all tags to the server",
		{ remote: name("Which server", "origin") },
		({ remote }) => sh`${git} push ${remote} --tags`,
	),
	run(
		"git_tag",
		"Mark a version",
		{
			tag: name("Its name, like v1.2.0"),
			message: maybe(text("What is in it")),
			commit: name("Which commit", "HEAD"),
		},
		({ tag, message, commit }) =>
			sh`${git} tag ${message ? sh`-a ${tag} -m ${message}` : tag} ${commit}`,
	),
	run(
		"git_remote_set",
		"Set the address of a server, new or known",
		{ remote: name("Its name", "origin"), url: name("Its address") },
		({ remote, url }) =>
			sh`${git} remote set-url ${remote} ${url} 2>/dev/null || ${git} remote add ${remote} ${url}`,
	),
	run(
		"git_remote_remove",
		"Forget a server",
		{ remote: name("Its name") },
		({ remote }) => sh`${git} remote remove ${remote}`,
	),
	run(
		"git_set_author",
		"Name and email that commits of this project carry",
		{ author: text("Name"), email: name("Email") },
		({ author, email }) =>
			sh`${git} config user.name ${author} && ${git} config user.email ${email}`,
	),
	run(
		"git_submodules_update",
		"Get the repositories inside this one",
		{},
		() => sh`${git} submodule update --init --recursive`,
		{ timeout: 600 },
	),
	run(
		"git_clean",
		"Delete files Git does not know. Shows them only, unless really is true",
		{ really: maybe(flag("Delete them")) },
		({ really }) => sh`${git} clean ${raw(really ? "-fd" : "-nd")}`,
	),
	run(
		"git_make_patch",
		"Write changes to a patch file",
		{ file: path("Patch file", "changes.patch"), since: name("Since", "HEAD") },
		({ file, since }) =>
			sh`${git} diff ${plain} --binary ${since} -- > ${file} && wc -c ${file}`,
	),
	run(
		"git_apply_patch",
		"Apply a patch file",
		{ file: path("Patch file") },
		({ file }) => sh`${git} apply --3way ${file} && ${git} status --short`,
	),
];
