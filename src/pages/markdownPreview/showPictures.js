import fileObjectUrl from "utils/fileObjectUrl";
import { isExternalLink, resolveMarkdownTarget } from "./renderer";

/**
 * Loads the pictures that lie next to a rendered document.
 * @param {Element} container
 * @param {string} baseUri of the document
 * @returns {Promise<string[]>} object urls, to be revoked in the end
 */
export default async function showPictures(container, baseUri) {
	const objectUrls = [];
	const images = Array.from(container.querySelectorAll("img[src]"));

	await Promise.all(
		images.map(async (image) => {
			const src = image.dataset.markdownSrc || image.getAttribute("src");
			if (isExternalLink(src)) return;
			const { url } = resolveMarkdownTarget(src, baseUri);
			if (!url) return;

			try {
				const objectUrl = await fileObjectUrl(url);

				image.setAttribute("src", objectUrl);
				image.setAttribute("loading", "lazy");
				image.setAttribute("decoding", "async");
				image.classList.add("markdown-image");
				objectUrls.push(objectUrl);
			} catch (error) {
				console.warn("Failed to resolve markdown image:", url, error);
				// Without a source, the text that describes the picture is shown.
				image.removeAttribute("src");
			}
		}),
	);

	return objectUrls;
}
