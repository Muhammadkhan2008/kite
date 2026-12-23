/**
 * One model in the Offline AI list: size, RAM, what it can do, and a button
 * to download, use or cancel it.
 */
export default function modelCard(
	model,
	{ job, have, active, onUse, onDownload, onRemove },
) {
	let action;
	if (job) {
		action = (
			<button type="button" className="oa-btn" onclick={() => job.abort()}>
				Cancel
			</button>
		);
	} else if (have) {
		action = active ? (
			<span className="oa-pill">In use</span>
		) : (
			<button type="button" className="oa-btn primary" onclick={onUse}>
				Use
			</button>
		);
	} else {
		action = (
			<button type="button" className="oa-btn" onclick={onDownload}>
				Download
			</button>
		);
	}
	return (
		<div className={`oa-model${active ? " active" : ""}`}>
			<div className="oa-row">
				<div className="oa-text">
					<strong>{model.name}</strong>
					<small>
						{[
							model.size,
							model.ram ? `${model.ram} GB RAM+` : "",
							model.tools === false
								? "Ask only"
								: model.tools
									? "Agent + Ask"
									: "",
						]
							.filter(Boolean)
							.join(" · ")}
					</small>
					{model.note && <small>{model.note}</small>}
				</div>
				{have && !job && (
					<button
						type="button"
						className="icon delete oa-icon"
						aria-label={`Delete ${model.name}`}
						onclick={onRemove}
					/>
				)}
				{action}
			</div>
			{job && progressBar(job)}
		</div>
	);
}

/** Changes in place: Cancel stays the same button while a finger is on it. */
function progressBar(job) {
	const $bar = <span />;
	const $status = <small />;
	job.show = () => {
		$bar.style.width = `${Math.round(job.progress * 100)}%`;
		$status.textContent = job.status;
	};
	job.show();
	return (
		<div className="oa-progress">
			{$bar}
			{$status}
		</div>
	);
}
