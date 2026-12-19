/**
 * Shared state of the bottom terminal panel, kept apart so quick tools can
 * read it without loading the terminal chunk.
 */
const state = {
	/** @type {import("components/terminal/terminal").default | null} */
	component: null,
	/** The panel was the last place the user typed or tapped. */
	focused: false,
};

/** The panel terminal when it should receive quick-tool keys, else null. */
export function focusedPanelTerminal() {
	return state.focused ? state.component : null;
}

export default state;
