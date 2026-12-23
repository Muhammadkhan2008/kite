import { askWorkspace } from "agent/workspace";
import toast from "components/toast";
import helpers from "utils/helpers";

/**
 * The project to work in, asked for when several are open. Says why and gives
 * null when there is none.
 * @param {boolean} [needsTerminal] the terminal must be able to open it
 */
export default async function currentWorkspace(needsTerminal = true) {
	try {
		const workspace = await askWorkspace();
		if (needsTerminal && !workspace.terminalPath) {
			toast(`"${workspace.name}" is not reachable from the terminal.`);
			return null;
		}
		return workspace;
	} catch (error) {
		toast(helpers.errorMessage(error));
		return null;
	}
}
