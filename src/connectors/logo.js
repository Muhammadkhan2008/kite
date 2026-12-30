import logos from "./logos.json";

/** Tiles for what has no logo among the free ones. */
const LETTERS = {
	context7: { color: "#059669", text: "C7" },
	custom: { color: "#64748B", text: "API" },
};

/**
 * The service's logo on a tile in its colour: it can be seen on every theme.
 * @param {string} id of the connector
 * @returns {string} address of a picture
 */
export default function logoOf(id) {
	const { color, path, text } = logos[id] || LETTERS[id];
	const ink = isLight(color) ? "#1b1b1b" : "#fff";
	const mark = path
		? `<path transform="translate(5.4 5.4) scale(.55)" fill="${ink}" d="${path}"/>`
		: `<text x="12" y="${text.length > 2 ? 15 : 16}" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="${text.length > 2 ? 8 : 11}" fill="${ink}">${text}</text>`;
	return `data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="${color}"/>${mark}</svg>`,
	)}`;
}

function isLight(color) {
	const [red, green, blue] = color
		.match(/\w\w/g)
		.map((part) => Number.parseInt(part, 16));
	return red * 0.299 + green * 0.587 + blue * 0.114 > 190;
}
