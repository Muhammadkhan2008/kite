import { builtIn } from "agent/skills/index";
import own from "agent/skills/own";
import { httpGet } from "agent/webTools";
import settingsPage from "components/settingsPage";
import toast from "components/toast";
import alert from "dialogs/alert";
import confirm from "dialogs/confirm";
import loader from "dialogs/loader";
import prompt from "dialogs/prompt";
import select from "dialogs/select";

const NEW = "new";
const ADDRESS = "address";
const OWN = "own:";
const KITE = "kite:";
const EXAMPLE = `---
name: my-skill
description: When the agent should use it
---
1. First do this.
2. Then check that.`;

/** The page that is open now. */
let shown = null;

/** Settings › AI Agent › Skills: Kite's and the user's own. */
export default async function skillSettings() {
	const kites = await builtIn();
	const items = [
		...own.list().map(({ name, about }) => ({
			key: `${OWN}${name}`,
			text: name,
			info: about,
			icon: "lightbulb",
			value: own.isOff(name) ? "Off" : "On",
			chevron: true,
			category: "Your skills",
		})),
		{
			key: NEW,
			text: "Write or paste a skill",
			info: "The format SKILL.md, which Claude Code and Cursor use too. You can also ask the agent to write one",
			icon: "add",
			chevron: true,
			category: "Add",
		},
		{
			key: ADDRESS,
			text: "Get one from the internet",
			info: "Address of a SKILL.md, for example on GitHub",
			icon: "public",
			chevron: true,
			category: "Add",
		},
		...kites.map(({ name, about, icon }) => ({
			key: `${KITE}${name}`,
			text: name
				.replace(/-/g, " ")
				.replace(/\b(api|seo|vm)\b/g, (short) => short.toUpperCase()),
			info: about,
			icon,
			checkbox: !own.isOff(name),
			category: "Made by Kite",
		})),
	];
	shown?.hide();
	const page = settingsPage("Skills", items, onItem, undefined, {
		preserveOrder: true,
		valueInTail: true,
		pageClassName: "detail-settings-page",
		listClassName: "detail-settings-list",
	});
	shown = page;
	page.onClose(() => {
		if (shown === page) shown = null;
	});
	page.show();
	return page;
}

async function onItem(key, value) {
	if (key === NEW) return write(EXAMPLE);
	if (key === ADDRESS) return fetchOne();
	if (key.startsWith(KITE))
		return own.switchOff(key.slice(KITE.length), !value);
	return menu(key.slice(OWN.length));
}

async function menu(name) {
	const isOff = own.isOff(name);
	const choice = await select(name, [
		["edit", "Read or edit"],
		["toggle", isOff ? "Switch on" : "Switch off"],
		["remove", "Remove"],
	]).catch(() => null);
	if (choice === "edit") return write(own.get(name), name);
	if (choice === "toggle") own.switchOff(name, !isOff);
	else if (choice === "remove") {
		if (!(await confirm("Remove", `Remove the skill "${name}"?`))) return;
		own.remove(name);
	} else return;
	reopen();
}

/** Asks for the text; the field stays open until it is a skill. */
async function write(text, before) {
	const source = await prompt("Skill (SKILL.md)", text, "textarea", {
		required: true,
		capitalize: false,
		rows: 8,
		fromTop: true,
		problem: whatIsWrong,
	});
	if (!source) return;
	const { name } = own.parse(source);
	if (name !== before && own.get(name)) {
		const question = `You have a skill "${name}" already. Replace it?`;
		if (!(await confirm("Replace", question))) return write(source, before);
	}
	own.save(source, before);
	toast("Saved. The agent can use it from now on");
	reopen();
}

function whatIsWrong(source) {
	if (source.trim() === EXAMPLE) {
		return "This is still the example: write your own name, description and steps.";
	}
	try {
		own.parse(source);
		return "";
	} catch (error) {
		return error.message;
	}
}

async function fetchOne() {
	const address = await prompt("Address of a SKILL.md", "", "url", {
		required: true,
		placeholder: "https://github.com/…/SKILL.md",
		test: (text) => /^https:\/\/\S+$/.test(text.trim()),
	});
	if (!address) return;
	loader.create("Skill", "Getting it…", { timeout: 3000 });
	let text;
	try {
		const answer = await httpGet(rawAddress(address.trim()));
		if (answer.status !== 200) {
			throw new Error(`The address answered ${answer.status}`);
		}
		text = answer.text;
	} catch (error) {
		return alert("Skill", error.message);
	} finally {
		loader.destroy();
	}
	// Somebody else wrote it, so the user reads it before the agent does.
	return write(text);
}

/** GitHub's page of a file is not the file. */
function rawAddress(address) {
	return address.replace(
		/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//,
		"https://raw.githubusercontent.com/$1/",
	);
}

function reopen() {
	if (shown) skillSettings();
}
