/**
 * The console's frame in the browser: Clerk sign-in, the API helper, the
 * tab bar and small helpers every tab uses. Tabs only show when the
 * signed-in role may see them.
 * @param {Record<string, (ui: any) => (root: HTMLElement, options?: any) => Promise<void>>} makers
 */
export default async function consoleShell(makers) {
	const $ = (id) => document.getElementById(id);
	let sayTimer = 0;
	// A short note at the bottom; it goes away by itself after a while.
	const say = (text, keep = false) => {
		clearTimeout(sayTimer);
		$("status").textContent = text || "";
		if (text && !keep) sayTimer = setTimeout(() => say(""), Math.max(6000, text.length * 80));
	};
	const el = (tag, props = {}, ...kids) => {
		const node = Object.assign(document.createElement(tag), props);
		node.append(...kids);
		return node;
	};
	const short = (n) => String(Math.round(n * 10) / 10);
	const fmt = (n) => (n >= 1e9 ? `${short(n / 1e9)}B` : n >= 1e6 ? `${short(n / 1e6)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
	const ago = (ms) => {
		const minutes = Math.round(ms / 60000);
		if (minutes < 60) return `${minutes} min`;
		const hours = Math.round(minutes / 60);
		return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`;
	};
	const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;
	const card = (title, ...kids) => el("div", { className: "card" }, el("h2", { textContent: title }), ...kids);
	try {
		await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
	} catch {
		$("lead").textContent = "Sign-in could not load. Reload the page.";
		return;
	}
	const clerk = window.Clerk;
	const api = async (method, path, body) => {
		const res = await fetch(path, {
			method,
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${await clerk.session.getToken()}` },
			body: body ? JSON.stringify(body) : undefined,
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw Object.assign(new Error(data.error?.message || `Failed (${res.status})`), { data });
		return data;
	};
	const TABS = [
		["overview", "Overview"], ["users", "Users"], ["plans", "Plans"], ["team", "Team"],
		["providers", "Providers"], ["gateway", "ApiDoct"], ["settings", "Settings"], ["log", "Log"],
	];
	let shown = null;
	let current = "overview";
	const ui = { api, el, say, fmt, ago, card, plural, me: null, go, parts: makers };
	const tabs = {};
	clerk.addListener(show);
	show();

	function show() {
		const signedIn = !!clerk.user;
		if (signedIn === shown) return;
		shown = signedIn;
		if (!signedIn) {
			$("app").hidden = true;
			$("lead").textContent = "Sign in with your Kite Cloud team account.";
			clerk.mountSignIn($("signin"), { forceRedirectUrl: location.href });
			return;
		}
		clerk.unmountSignIn($("signin"));
		start();
	}

	async function start() {
		say("Loading…", true);
		try {
			ui.me = await api("GET", "/v1/admin/me");
		} catch (error) {
			$("lead").textContent = error.message;
			say("");
			return;
		}
		$("lead").textContent = `Signed in as ${ui.me.name || clerk.user.fullName || ui.me.userId} · ${ui.me.label}`;
		// With ApiDoct in front, the providers are its business.
		const mine = TABS.filter(([id]) => id !== (ui.me.gateway ? "providers" : "gateway"));
		for (const [id] of mine) tabs[id] = makers[id](ui);
		$("tabs").replaceChildren(
			...mine.map(([id, label]) => {
				const $tab = el("button", { type: "button", className: "tab", textContent: label, onclick: () => go(id) });
				$tab.dataset.tab = id;
				return $tab;
			}),
		);
		$("signout").onclick = () => clerk.signOut();
		$("refresh").onclick = () => go(current);
		$("app").hidden = false;
		go(location.hash.slice(1) || "overview");
	}

	async function go(id, options) {
		current = tabs[id] ? id : "overview";
		history.replaceState(null, "", `#${current}`);
		for (const $tab of $("tabs").children) $tab.classList.toggle("on", $tab.dataset.tab === current);
		say("Loading…", true);
		try {
			await tabs[current]($("view"), options);
			say("");
		} catch (error) {
			say(error.message);
		}
		window.scrollTo(0, 0);
	}
}
