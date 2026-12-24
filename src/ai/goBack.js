import { undoIo } from "agent/fileText";
import toast from "components/toast";
import select from "dialogs/select";

/**
 * Asks what happens to the files when a conversation goes back to an earlier
 * message, and puts them back if that is wanted.
 * @param {import("agent/changes").default[]} changeSets of the tasks since then
 * @param {string} project
 * @returns {Promise<"nothing"|"undone"|"kept"|null>} null: the user stays
 */
export default async function filesGoBack(changeSets, project) {
	const paths = new Set(
		changeSets.flatMap((changes) =>
			changes.files.filter(isThere).map(({ path }) => path),
		),
	);
	if (!paths.size) return "nothing";
	const files = paths.size === 1 ? [...paths][0] : `${paths.size} files`;
	const choice = await select("Go back to this message", [
		{
			value: "undone",
			text: `Put ${files} back`,
			subText: "As before this message. What commands did stays.",
			icon: "undo",
		},
		{
			value: "kept",
			text: "Keep the files",
			subText: "Only the conversation goes back.",
			icon: "check",
		},
	]);
	if (choice === "undone") await putBack(changeSets, undoIo({ url: project }));
	return choice || null;
}

/** The newest task first: each one knows the files as it found them. */
async function putBack(changeSets, io) {
	const left = new Set();
	for (const changes of [...changeSets].reverse()) {
		for (const file of changes.files.filter(isThere)) {
			try {
				const result = await changes.undo(file.url, io, { kept: true });
				if (!result.ok) left.add(file.path);
			} catch (error) {
				console.error(error);
				left.add(file.path);
			}
		}
	}
	if (left.size) {
		toast(
			`Not put back, because of other changes: ${[...left].join(", ")}`,
			6000,
		);
	}
}

function isThere({ state }) {
	return state !== "undone";
}
