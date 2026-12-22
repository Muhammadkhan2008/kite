/**
 * Deleting an account. Everything about the user goes, except a one-way
 * hash of the account id with today's counts and whether it was blocked:
 * otherwise deleting and signing up again would reset the daily limit or
 * lift a block. The hash is dropped the next day (kept while blocked).
 * @param {{store: any, now: () => number, dayStart: (time: number) => number, sha256: (text: string) => Promise<string>}} deps
 */
export default function accounts({ store, now, dayStart, sha256 }) {
	return { forget, wasBlocked, carried };

	async function forget(userId) {
		const user = await store.getUser(userId);
		if (!user) return;
		const day = dayStart(now());
		const used = await store.usageSince(userId, day);
		const earlier = await carried(user);
		await store.addDeparted?.({
			hash: await sha256(userId),
			day,
			requests: used.requests + earlier.requests,
			tokens: used.tokens + earlier.tokens,
			blocked: Boolean(user.blocked),
		});
		await store.removeUser(userId);
	}

	/** A new sign-up with an account that was blocked when it was deleted. */
	async function wasBlocked(userId) {
		const row = await store.departed?.(await sha256(userId));
		return Boolean(row?.blocked);
	}

	/** Today's use from before this user deleted the account and came back. */
	async function carried(user) {
		const none = { requests: 0, tokens: 0 };
		const day = dayStart(now());
		if (!store.departed || (user.created || 0) < day) return none;
		const row = await store.departed(await sha256(user.id));
		return row?.day === day ? { requests: row.requests, tokens: row.tokens } : none;
	}
}
