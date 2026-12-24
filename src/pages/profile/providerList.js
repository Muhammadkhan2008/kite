import aiConfig from "ai/config";

/**
 * The user's own AI providers, with the model of the one in use.
 * @param {() => void} openSettings
 */
export default function providerList(openSettings) {
	const connected = aiConfig.connected();
	const active = aiConfig.activeProvider();
	return [
		<div className="profile-card-head">
			<strong>Connected providers</strong>
			<small>{connected.length}</small>
		</div>,
		connected.length ? (
			<ul>
				{connected.map((provider) => (
					<li>
						<span className="icon vpn_key" aria-hidden="true" />
						<span className="profile-key-name">
							{provider.name}
							<small>{detail(provider, active)}</small>
						</span>
						{provider.id === active.id && (
							<span className="profile-pill">Active</span>
						)}
					</li>
				))}
			</ul>
		) : (
			<div>
				<p>None yet. Add a key from any provider, free ones work too.</p>
				<div className="profile-actions">
					<button type="button" onclick={openSettings}>
						Add a provider
					</button>
				</div>
			</div>
		),
	];
}

/** The model in use, or the host of a provider with its own address. */
function detail(provider, active) {
	if (provider.id === active.id) return aiConfig.activeModel();
	try {
		return new URL(aiConfig.baseUrlOf(provider)).host;
	} catch {
		return "";
	}
}
