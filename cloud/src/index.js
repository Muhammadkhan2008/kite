import createApp from "./app.js";
import d1Store from "./d1Store.js";

/** Cloudflare Workers entry. Secrets and settings come from wrangler.toml. */
export default {
	fetch(request, env) {
		return createApp({ store: d1Store(env.DB), env })(request);
	},
	/** Daily: drop usage rows and sessions older than the retention period. */
	async scheduled(event, env) {
		const days = Number(env.RETENTION_DAYS || 90);
		const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
		await env.DB.batch([
			env.DB.prepare("DELETE FROM usage WHERE at < ?1").bind(cutoff),
			env.DB.prepare("DELETE FROM sessions WHERE expires < ?1").bind(Date.now()),
		]);
	},
};
