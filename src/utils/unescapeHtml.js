const ENTITY = /&(?:#x[\da-f]+|#\d+|[a-z][\da-z]*);?/gi;

/** One entity at a time: the tags of the text must stay text. */
export default function unescapeHtml(text) {
	const $entity = document.createElement("i");
	return text.replace(ENTITY, (entity) => {
		$entity.innerHTML = entity;
		return $entity.textContent;
	});
}
