/**
 * Pictures the user attached: `images` of a user message, as data URLs.
 */

/** The agent sends the conversation with every step; old pictures cost again. */
const OLD = "[The user attached a picture here. It is not sent again.]";
const BLIND =
	"[Kite: the user attached a picture here, but this model cannot see pictures. Say so, and that a model with vision can be picked in Settings › AI Agent › Model.]";

/** @param {object[]} messages */
export function hasPictures(messages) {
	return messages.some(({ images }) => images?.length);
}

/**
 * The conversation with the newest pictures only, or with none for a model
 * that cannot see them.
 * @param {object[]} messages
 * @param {import("../quirks").Quirks} quirks
 */
export function choosePictures(messages, { noPictures } = {}) {
	const newest = messages.findLast(({ images }) => images?.length);
	return messages.map((message) => {
		if (!message.images?.length) return message;
		if (message === newest && !noPictures) return message;
		const { images, ...rest } = message;
		return {
			...rest,
			content: `${message.content}\n\n${noPictures ? BLIND : OLD}`,
		};
	});
}

/**
 * The content of a user message: plain text, or parts when it has pictures.
 * @param {object} message
 * @param {(text: string) => object} textPart
 * @param {(url: string, type: string, data: string) => object} picturePart
 * @returns {string|object[]}
 */
export function contentOf({ content, images }, textPart, picturePart) {
	if (!images?.length) return content;
	const pictures = images.map((url) => {
		const [, type, data] = /^data:([^;,]+);base64,(.*)$/.exec(url) || [];
		return picturePart(url, type, data);
	});
	return [...pictures, textPart(content)];
}
