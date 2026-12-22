import toast from "components/toast";
import aiConfig from "./config";
import { MOST, pickPictures, readPictures } from "./pictures";
import { loadQuirks } from "./quirks";

/** The pictures that go with the next message, and the button to add them. */
export default function pictureTray() {
	let list = [];
	const $el = <div className="ai-pictures" hidden={true}></div>;
	const $button = (
		<span
			className="ai-chip"
			title="Attach pictures"
			onclick={async () => add(await pickPictures())}
		>
			<span className="icon image"></span>
		</span>
	);
	return {
		$el,
		$button,
		get list() {
			return [...list];
		},
		add,
		clear() {
			list = [];
			render();
		},
		/** Takes a copied screenshot; text is pasted as always. */
		async onpaste(event) {
			const files = [...(event.clipboardData?.files || [])];
			if (!files.some(({ type }) => type.startsWith("image/"))) return;
			event.preventDefault();
			add(await readPictures(files));
		},
	};

	function add(pictures) {
		if (!pictures.length) return;
		if (list.length + pictures.length > MOST) {
			toast(`At most ${MOST} pictures go with a message`);
		}
		list = [...list, ...pictures].slice(0, MOST);
		render();
		const model = aiConfig.activeModel();
		if (loadQuirks(aiConfig.activeBaseUrl(), model).noPictures) {
			toast(`${model} cannot see pictures. Pick a model with vision.`);
		}
	}

	function render() {
		$el.textContent = "";
		$el.hidden = !list.length;
		for (const picture of list) {
			$el.append(
				<button
					type="button"
					title="Remove picture"
					onclick={() => {
						list = list.filter((it) => it !== picture);
						render();
					}}
				>
					<img src={picture} alt="" />
					<span className="icon clearclose"></span>
				</button>,
			);
		}
	}
}
