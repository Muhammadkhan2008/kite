import cloud from "./cloud";
import store from "./cloudStore";
import aiConfig from "./config";

const CHECK_EVERY = 10 * 60 * 1000;

/**
 * Kite Cloud's maintenance message and announcement above the chat. Only
 * people who use Kite Cloud ask the server for them; an app that runs on the
 * user's own key contacts nobody.
 */
export default function cloudNotice() {
	const $el = <div className="ai-cloud-notices"></div>;
	let checked = 0;
	const offs = [aiConfig.onChange(render), cloud.onChange(render)];
	render();
	return {
		$el,
		/** Asks the server again, at most every few minutes. */
		async refresh() {
			if (!inUse() || Date.now() - checked < CHECK_EVERY) return;
			checked = Date.now();
			await cloud.refresh().catch(() => {
				checked = 0;
			});
		},
		dispose() {
			for (const off of offs) off();
		},
	};

	function render() {
		$el.replaceChildren(...(inUse() ? notices() : []));
	}
}

function inUse() {
	const active = aiConfig.activeProvider().cloud;
	return cloud.isAvailable() && (active || !!cloud.session());
}

function notices() {
	const { maintenance, announcement } = cloud.cachedStatus();
	const list = [];
	if (maintenance && aiConfig.activeProvider().cloud) {
		list.push(
			<div className="ai-cloud-notice warn" role="status">
				<span className="icon warningreport_problem"></span>
				<span className="text">
					<strong>Kite Cloud is paused</strong>
					{maintenance}
				</span>
			</div>,
		);
	}
	if (announcement && announcement !== store.seenAnnouncement) {
		list.push(
			<div className="ai-cloud-notice" role="status">
				<span className="icon notifications"></span>
				<span className="text">{announcement}</span>
				<button
					type="button"
					className="icon clearclose"
					aria-label="Dismiss announcement"
					title="Dismiss"
					onclick={() => {
						store.seenAnnouncement = announcement;
					}}
				></button>
			</div>,
		);
	}
	return list;
}
