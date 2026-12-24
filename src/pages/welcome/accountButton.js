import cloud from "ai/cloud";

/**
 * "Sign in" at the top of the home page, or the name of the account.
 * @returns {{$el: HTMLElement, dispose: () => void}}
 */
export default function accountButton() {
	const $el = (
		<button type="button" className="home-account" onclick={open}></button>
	);
	const dispose = cloud.onChange(render);
	render();
	return { $el, dispose };

	function render() {
		const login = cloud.session()?.login;
		$el.hidden = !cloud.isAvailable();
		$el.replaceChildren(
			<span className="icon account_circle" aria-hidden="true"></span>,
			<span className="home-login">{login || "Sign in"}</span>,
		);
	}

	function open() {
		acode.exec("open", cloud.session() ? "ai-cloud" : "sign-in");
	}
}
