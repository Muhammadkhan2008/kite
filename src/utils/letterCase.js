const WORD_LETTER = /[^\p{L}\p{M}\p{N}]+/u;
const FIRST_LETTER = /(?<![\p{L}\p{M}\p{N}'’])\p{L}/gu;

/** How each command writes a text; `name` ones make one name of a line. */
export default {
	upper: (text) => text.toUpperCase(),
	lower: (text) => text.toLowerCase(),
	title: (text) =>
		text.toLowerCase().replace(FIRST_LETTER, (char) => char.toUpperCase()),
	camel: name((words) =>
		words
			.map((word, index) => (index ? capitalize(word) : word.toLowerCase()))
			.join(""),
	),
	pascal: name((words) => words.map(capitalize).join("")),
	snake: name((words) => words.join("_").toLowerCase()),
	kebab: name((words) => words.join("-").toLowerCase()),
	constant: name((words) => words.join("_").toUpperCase()),
};

/** Works line by line, so indentation and line breaks stay. */
function name(join) {
	return (text) =>
		text.replace(/\S(?:.*\S)?/g, (line) => {
			const words = splitWords(line);
			return words.length ? join(words) : line;
		});
}

function splitWords(text) {
	return text
		.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
		.replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
		.split(WORD_LETTER)
		.filter(Boolean);
}

function capitalize(word) {
	return word.toLowerCase().replace(/^./u, (char) => char.toUpperCase());
}
