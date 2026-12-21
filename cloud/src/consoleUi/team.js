/**
 * The Team tab: the founder appoints admins, support and viewers by their
 * Clerk user id (each person sees their id when they open /admin), and
 * changes or removes them. Others see the team read-only.
 * @param {any} ui
 */
export default function teamTab(ui) {
	const { api, el, say, me } = ui;
	return async function render($root, prefill = {}) {
		const data = await api("GET", "/v1/admin/team");
		const manage = me.can.includes("team");
		const label = (role) => data.roles[role]?.label || role;
		const WORDS = {
			view: "see everything", "users.block": "block users", "users.signout": "sign users out",
			"users.limits": "set user limits", "users.delete": "delete users", providers: "manage providers and keys",
			settings: "change settings", team: "appoint the team",
		};
		const powers = (role) => (data.roles[role]?.can || []).map((item) => WORDS[item] || item).join(", ");
		const members = data.members.map((member) =>
			el(
				"div",
				{ className: "card" },
				el("div", { className: "row" }, el("h2", { textContent: member.name || (member.fixed ? "Founder" : member.userId) }), el("span", { className: "pill", textContent: label(member.role) }), member.userId === me.userId ? el("span", { className: "pill ok", textContent: "you" }) : ""),
				el("p", { className: "mut small", textContent: member.userId }),
				el("p", { className: "mut", textContent: `Can ${powers(member.role)}.` }),
				manage && !member.fixed
					? el(
							"div",
							{ className: "row" },
							...data.appointable
								.filter((role) => role !== member.role)
								.map((role) => el("button", { type: "button", className: "plain", textContent: `Make ${label(role)}`, onclick: () => save({ userId: member.userId, name: member.name, role }) })),
							el("button", { type: "button", className: "plain danger", textContent: "Remove", onclick: async () => {
								if (!confirm(`Remove ${member.name || member.userId} from the team?`)) return;
								try { await api("DELETE", `/v1/admin/team/${encodeURIComponent(member.userId)}`); say("Removed."); render($root); } catch (error) { say(error.message); }
							} }),
						)
					: "",
			),
		);
		const parts = [];
		if (manage) {
			const $id = el("input", { placeholder: "user_…", value: prefill.userId || "", autocomplete: "off" });
			const $name = el("input", { placeholder: "Name (optional)", value: prefill.name || "", maxLength: 60 });
			const $role = el("select", {}, ...data.appointable.map((role) => el("option", { value: role, textContent: label(role) })));
			parts.push(
				el(
					"form",
					{ className: "card", onsubmit: (event) => { event.preventDefault(); save({ userId: $id.value, name: $name.value, role: $role.value }); } },
					el("h2", { textContent: "Appoint someone" }),
					el("p", { className: "mut", textContent: "Ask them to open this page and sign in. It shows their id (user_…). Paste it here and pick a role." }),
					el("label", { textContent: "Clerk user id" }), $id,
					el("label", { textContent: "Name" }), $name,
					el("label", { textContent: "Role" }), $role,
					el("p", { className: "mut small", textContent: "Admin: users, limits, providers, settings. Support: block and sign out users. Viewer: look only." }),
					el("div", { className: "row" }, el("button", { type: "submit", textContent: "Appoint" })),
				),
			);
		}
		$root.replaceChildren(...parts, ...members);

		async function save(member) {
			try {
				await api("POST", "/v1/admin/team", member);
				say("Saved.");
				render($root);
			} catch (error) {
				say(error.message);
			}
		}
	};
}
