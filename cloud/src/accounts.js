/** Gmail delivers these to one mailbox, however the name is written. */
const GMAIL = /^(gmail|googlemail)\.com$/;

/**
 * Whose account it is, and deleting one. A person is known by the sign-in's
 * id and by their mailbox: a new sign-in with the same address (Clerk lets
 * people delete theirs) gets the same Kite account and its daily limit back.
 * Of the address only a hash made with the server's secret is stored.
 *
 * When an account is deleted everything about the user goes, except one-way
 * hashes of the id and the mailbox with today's counts and whether it was
 * blocked: otherwise deleting and signing up again would reset the daily
 * limit or lift a block. They are dropped the next day (kept while blocked).
 * @param {{store: any, now: () => number, dayStart: (time: number) => number, sha256: (text: string) => Promise<string>, secret?: string}} deps
 */
export default function accounts({ store, now, dayStart, sha256, secret = "" }) {
	return { find, remember, forget, wasBlocked, carried };

	/**
	 * The account of a sign-in.
	 * @param {string} id
	 * @param {string} email
	 * @returns {Promise<{id: string, mail: string, known: any}>}
	 */
	async function find(id, email) {
		const mail = await mailboxHash(email);
		const known = await store.getUser(id);
		if (known || !mail) return { id, mail, known };
		const same = await store.userByMail?.(mail);
		return { id: same?.id || id, mail, known: same || null };
	}

	/** Keeps the mailbox with the account. */
	async function remember(id, mail) {
		if (mail) await store.setMail?.(id, mail);
	}

	async function forget(userId) {
		const user = await store.getUser(userId);
		if (!user) return;
		const day = dayStart(now());
		const used = await store.usageSince(userId, day);
		const earlier = await carried(user);
		for (const hash of await hashesOf(userId, user.mail)) {
			await store.addDeparted?.({
				hash,
				day,
				requests: used.requests + earlier.requests,
				tokens: used.tokens + earlier.tokens,
				blocked: Boolean(user.blocked),
			});
		}
		await store.removeUser(userId);
	}

	/** A new sign-up with an account that was blocked when it was deleted. */
	async function wasBlocked(userId, mail = "") {
		return (await departed(userId, mail)).some((row) => row.blocked);
	}

	/** Today's use from before this user deleted the account and came back. */
	async function carried(user) {
		const none = { requests: 0, tokens: 0 };
		const day = dayStart(now());
		if (!store.departed || (user.created || 0) < day) return none;
		const rows = (await departed(user.id, user.mail)).filter((row) => row.day === day);
		return {
			requests: Math.max(0, ...rows.map((row) => row.requests)),
			tokens: Math.max(0, ...rows.map((row) => row.tokens)),
		};
	}

	async function departed(userId, mail) {
		const hashes = await hashesOf(userId, mail);
		const rows = await Promise.all(hashes.map((hash) => store.departed?.(hash)));
		return rows.filter(Boolean);
	}

	async function hashesOf(userId, mail) {
		return [await sha256(userId), ...(mail ? [await sha256(mail)] : [])];
	}

	async function mailboxHash(email) {
		const [, name, host] = /^([^@\s]+)@([^@\s]+)$/.exec(String(email).trim().toLowerCase()) || [];
		if (!name) return "";
		const mailbox = GMAIL.test(host) ? `${name.split("+")[0].replace(/\./g, "")}@gmail.com` : `${name}@${host}`;
		return sha256(`mailbox ${secret} ${mailbox}`);
	}
}
