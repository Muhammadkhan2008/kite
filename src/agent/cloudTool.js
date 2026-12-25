import cloudRun, { machinesIn } from "cloudRun";

const MOST_TEXT = 6000;

/** @type {import("./tools").AgentTool} */
export default {
	name: "run_in_cloud",
	description:
		"Run a shell command (bash) on real Linux, Windows, Mac or Android emulator machines of GitHub Actions, with the project as it is now, and return the output of each. Needs a project in the user's own GitHub repository. Use it only to build or test this project on a system the phone does not have; it takes minutes and may cost the user money, so use run_command for the rest. Nothing is installed for the project: start the command with that, e.g. npm ci && npm test. On android the command runs on Linux next to a started emulator, with adb.",
	risk: "outside",
	place: "GitHub Actions, in your own repository",
	isFor: (workspace) => !!workspace.terminalPath,
	parameters: {
		type: "object",
		properties: {
			command: { type: "string", description: "Command for bash" },
			machines: {
				type: "array",
				items: { type: "string", enum: ["linux", "windows", "mac", "android"] },
			},
			minutes: {
				type: "number",
				description: "Each machine is stopped after this, 2-30. Default 10",
			},
		},
		required: ["command", "machines"],
	},
	title: ({ machines, command }) =>
		`Cloud (${[machines].flat().join(", ")}): ${command}`,
	run,
};

async function run(args, { workspace, signal, onOutput }) {
	const command = String(args.command || "").trim();
	if (!command) throw new Error("Give a command to run");
	const { repo, page, left, kept, results } = await cloudRun(
		workspace,
		{
			command,
			machines: machinesIn(args.machines),
			minutes: Math.min(30, Math.max(2, Math.round(args.minutes) || 10)),
		},
		{ signal, onProgress: onOutput },
	);
	const parts = results.map(({ name, state, code, text }) => {
		const cut = Math.max(0, text.length - MOST_TEXT);
		const end = code === null ? "the command did not end" : `exit code ${code}`;
		return `== ${name}: ${state}, ${end}\n${cut ? `… (${cut} characters cut)\n` : ""}${text.slice(cut) || "(no output)"}`;
	});
	if (left.length) {
		parts.push(`Not sent, they look secret: ${left.join(", ")}`);
	}
	if (kept) {
		parts.push(
			`GitHub did not remove the temporary branch ${kept}. Tell the user, who can delete it on GitHub.`,
		);
	}
	return `Ran in ${repo}: ${page}\n\n${parts.join("\n\n")}`;
}
