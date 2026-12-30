/** More would push the task itself into the background. */
const MOST = 3;
const SEPARATOR = "[^\\p{L}\\p{N}]";

/**
 * The skills whose words are in the user's message. Small models start to
 * work without a look at the list of skills, so Kite hands these over itself.
 * @param {string} prompt
 * @param {import("./index").Skill[]} skills
 * @param {{vm?: object}} workspace
 * @returns {import("./index").Skill[]} the best first
 */
export default function fittingSkills(prompt, skills, { vm }) {
	return skills
		.filter(({ isForVm }) => vm || !isForVm)
		.map((skill) => ({ skill, hits: hitsOf(skill, prompt) }))
		.filter(({ hits }) => hits)
		.sort((a, b) => b.hits - a.hits)
		.slice(0, MOST)
		.map(({ skill }) => skill);
}

/** What the model reads with the user's message. */
export function skillsText(skills) {
	return skills
		.map(
			({ name, text }) =>
				`[Kite: this task fits the skill "${name}". Follow it, without calling use_skill for it.]\n${text}`,
		)
		.join("\n\n");
}

/** "words: a, b c" at the top of a SKILL.md. */
export function wordsOf(field) {
	return field
		.split(",")
		.map((word) => word.trim())
		.filter(Boolean);
}

function hitsOf({ words = [] }, prompt) {
	return words.filter((word) => {
		const plain = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		return new RegExp(`(^|${SEPARATOR})${plain}s?($|${SEPARATOR})`, "iu").test(
			prompt,
		);
	}).length;
}
