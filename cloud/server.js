/**
 * Kite Cloud for Node hosts such as Render, with Postgres (e.g. Supabase).
 *
 *   DATABASE_URL   Postgres connection string (the kite_cloud_server role)
 *   PORT           set by the host
 *   and the settings app.js reads (MODEL, UPSTREAM_URL, UPSTREAM_KEY,
 *   CLERK_PUBLISHABLE_KEY, PUBLIC_URL, ...). See README.md.
 */
import postgres from "postgres";
import createApp from "./src/app.js";
import serve from "./src/node.js";
import pgStore from "./src/pgStore.js";

const DAY = 24 * 60 * 60 * 1000;
const env = process.env;

if (!env.DATABASE_URL) {
	console.error("DATABASE_URL is not set.");
	process.exit(1);
}

const sql = postgres(env.DATABASE_URL, {
	ssl: env.DATABASE_SSL === "off" ? false : "require",
	max: Number(env.DATABASE_POOL || 5),
	prepare: false,
	idle_timeout: 60,
});
const store = pgStore(sql);
const port = Number(env.PORT || 10000);
const server = await serve(createApp({ store, env }), { port, host: "0.0.0.0" });
console.log(`Kite Cloud listening on ${port}`);

if (await cleanup()) console.log("Database connected");
setInterval(cleanup, DAY).unref();

/** Drops usage older than the retention period and expired sign-ins. */
async function cleanup() {
	const days = Number(env.RETENTION_DAYS || 90);
	try {
		await store.cleanup(Date.now() - days * DAY, Date.now());
		return true;
	} catch (error) {
		console.error("Database cleanup failed:", error.message);
		return false;
	}
}

for (const signal of ["SIGTERM", "SIGINT"]) {
	process.on(signal, () => {
		// A new version takes over: finish the answers in progress first.
		const quit = async () => {
			await sql.end({ timeout: 5 });
			process.exit(0);
		};
		server.close(quit);
		server.closeIdleConnections();
		setTimeout(quit, 25_000).unref();
	});
}
