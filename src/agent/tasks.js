/** Tasks that Kite writes for the user, for buttons and "/" commands. */
export const REVIEW = [
	"Review my changes before I commit them. Start with get_changes and read the code around a change before you judge it.",
	"Look for real mistakes: wrong logic, forgotten cases, callers that no longer fit, leftovers of debugging, passwords or keys.",
	"Do not change any file. List what you found with file and line, the worst first, and how to fix it. When there is nothing, say so.",
].join("\n");

export const RULES =
	"Explore this project and write AGENTS.md in its root for coding agents: what the project is, how to run and test it, how the folders are organised and the code style in use. Only write what you checked, in at most 60 lines.";

export const FIX = [
	"Find what is broken and fix it. Call get_problems, and run the project's tests or its build when it has them.",
	"Fix the cause, not the message, and change nothing else. Check again at the end and tell me what was wrong.",
].join("\n");

export const TESTS = [
	"Write tests for the code I name, or else for my latest changes (get_changes). Use the project's own test tool and style. When it has none, choose the smallest one that works here.",
	"Test what can really go wrong, and run the tests. When one finds a mistake in the code, tell me about it and do not bend the test.",
].join("\n");

export const EXPLAIN = [
	"Explain the code I name, or else this project. Read it first.",
	"Say in a few short paragraphs what it does, how its parts work together and where I should start reading. Do not change any file.",
].join("\n");

export const CONFLICTS = [
	"Resolve the merge conflicts in this repository. Call get_changes to see which files have them, then read each file and both sides of every conflict.",
	"Keep what both sides wanted. Where they contradict each other and the code does not tell which one is right, ask me and do not guess.",
	"Leave no marks behind, check the files with get_problems, and tell me for each file what you kept. Do not stage or commit anything: I look at it first.",
].join("\n");

export const COMMIT = [
	"Commit my changes. Look at them with get_changes first; when they do different things, make a commit for each.",
	"Write the messages in the style of the last commits. Leave out what looks like a secret or like a file nobody meant to add, and tell me about it. Do not push.",
].join("\n");

/** Ask mode only talks; this puts what it said into the project. */
export function applyAnswer(question, answer) {
	return [
		"Put the code of the answer below into my project. Read the files it is about first, and change only what the answer changes. Where it leaves something out, such as `...`, keep what the file has.",
		"When it does not say which file it means, find the right one. Check the files with get_problems at the end.",
		`My question was:\n${question}`,
		`The answer:\n${answer}`,
	].join("\n\n");
}
