import frontMatter from "../frontMatter";
import { wordsOf } from "./fitting";

/** The user's own skills, as SKILL.md texts by name. */
const OWN = "kite.skills";
/** Names of the ones that are switched off. */
const OFF = "kite.skills.off";
const NAME = /^[\w-]{1,40}$/;
const MOST_TEXT = 40_000;

export default { list, get, save, remove, isOff, switchOff, parse };

/** @returns {import("./index").Skill[]} */
function list() {
	return Object.entries(read(OWN, {})).map(([name, source]) => {
		const { body, field } = frontMatter(source);
		return {
			name,
			about: field("description"),
			text: body,
			words: wordsOf(field("words")),
			from: "user",
		};
	});
}

/** The whole text, to edit it. */
function get(name) {
	return read(OWN, {})[name] || "";
}

/**
 * @param {string} source a SKILL.md
 * @param {string} [before] the name it had
 * @returns {string} its name
 */
function save(source, before) {
	const { name } = parse(source);
	const all = read(OWN, {});
	if (before && before !== name) delete all[before];
	localStorage.setItem(OWN, JSON.stringify({ ...all, [name]: source }));
	return name;
}

function remove(name) {
	const { [name]: gone, ...all } = read(OWN, {});
	localStorage.setItem(OWN, JSON.stringify(all));
	switchOff(name, false);
}

function isOff(name) {
	return read(OFF, []).includes(name);
}

function switchOff(name, off) {
	const others = read(OFF, []).filter((it) => it !== name);
	localStorage.setItem(OFF, JSON.stringify(off ? [...others, name] : others));
}

/**
 * Reads a SKILL.md, the format Claude Code, Cursor and others use too.
 * @throws {Error} that tells the user what is missing
 */
function parse(source) {
	const { body, field } = frontMatter(String(source || "").trimStart());
	const name = field("name").trim().toLowerCase().replace(/\s+/g, "-");
	const about = field("description");
	if (!NAME.test(name)) {
		throw new Error(
			'It needs a line "name: my-skill" at the top, between two lines of ---. Use letters, digits and -.',
		);
	}
	if (!about) {
		throw new Error(
			'It needs a line "description: …" at the top that says when the agent should use it.',
		);
	}
	if (!body) throw new Error("There are no instructions below the second ---.");
	if (source.length > MOST_TEXT) {
		throw new Error(
			`It is too long for a model: at most ${MOST_TEXT / 1000},000 letters.`,
		);
	}
	return { name, about, text: body };
}

function read(key, otherwise) {
	try {
		return JSON.parse(localStorage.getItem(key)) || otherwise;
	} catch {
		return otherwise;
	}
}
