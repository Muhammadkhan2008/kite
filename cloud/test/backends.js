import { afterAll } from "vitest";
import memoryStore from "../src/memoryStore.js";
import pgStore from "../src/pgStore.js";

// The same checks run on the in-memory store and, when
// KITE_TEST_DATABASE_URL is set, on a real Postgres that is emptied before
// each test (so run those with --no-file-parallelism, on a test database).
const url = process.env.KITE_TEST_DATABASE_URL;
const postgres = url ? (await import("postgres")).default : null;
const sql = url ? postgres(url, { prepare: false, onnotice: () => {} }) : null;

/** [name, makeStore, empty] for describe.each. */
export default function backends() {
	afterAll(() => sql?.end());
	const list = [["memory", () => memoryStore(), async () => {}]];
	if (sql) list.push(["Postgres", () => pgStore(sql), empty]);
	return list;
}

async function empty() {
	await sql`TRUNCATE kite_cloud.users, kite_cloud.sessions, kite_cloud.pending,
		kite_cloud.usage, kite_cloud.providers, kite_cloud.team, kite_cloud.settings,
		kite_cloud.audit, kite_cloud.departed, kite_cloud.gateway_backup CASCADE`;
}
