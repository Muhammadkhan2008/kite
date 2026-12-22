import fsOperation from "fileSystem";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";
import config from "lib/config";
import projects from "lib/projects";
import deleteEntry from "utils/deleteEntry";
import freeName from "utils/freeName";
import helpers from "utils/helpers";
import Url from "utils/Url";

/**
 * Makes a project from a template the user picks, in a new folder. Nothing
 * stays behind when it fails.
 * @param {string} dir where the new folder goes
 * @returns {Promise<string|null>} the new folder, null when the user stops
 */
export default async function newProject(dir) {
	const templates = projects.list();
	const template = await select(
		strings["new project"],
		templates.map(({ name, icon }) => [name, name, icon]),
	);
	if (!template) return null;

	const typed = await prompt(
		strings["project name"],
		await freeName(dir, template),
		"text",
		{ required: true, match: config.FILE_NAME_REGEX },
	);
	const name = helpers.fixFilename(typed);
	if (!name) return null;
	if (await fsOperation(Url.join(dir, name)).exists())
		throw new Error(`"${name}" already exists in this folder.`);

	const $loader = loader.create(name, `${strings.loading}...`);
	let folder = null;
	try {
		const files = await projects.get(template).files();
		folder = await fsOperation(dir).createDirectory(name);
		for (const [path, content] of Object.entries(files)) {
			await helpers.createFileStructure(folder, path);
			const text = content.replace(/<%name%>/g, () => name);
			await fsOperation(Url.join(folder, path)).writeFile(text);
		}
		return folder;
	} catch (error) {
		if (folder) await deleteEntry(folder, true).catch(console.error);
		throw error;
	} finally {
		$loader.destroy();
	}
}
