/**
 * The owner's page for Kite Cloud's model providers (/admin). Signs in with
 * Clerk and talks to /v1/admin/*. Everything shown is built with
 * textContent, so stored names and models are never parsed as HTML.
 * @param {{frontendApi: string, publishableKey: string}} clerk
 */
export default function adminPage({ frontendApi, publishableKey }) {
	const base = `https://${frontendApi}/npm`;
	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Kite Cloud admin</title>
<style>
:root{color-scheme:dark;--bg:#232936;--card:#2b3242;--ink:#e7eaf0;--mut:#a0a8b8;--line:#39414f;--acc:#ff7a5c;--ok:#6fcf97;--bad:#ff6b6b}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif;padding:16px}
main{max-width:720px;margin:0 auto}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:0 0 6px}
p,.mut{color:var(--mut);margin:0 0 12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 12px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.pill{font-size:12px;border:1px solid var(--line);border-radius:99px;padding:2px 8px;color:var(--mut)}
.pill.ok{color:var(--ok);border-color:var(--ok)}.pill.bad{color:var(--bad);border-color:var(--bad)}
button{min-height:40px;border:0;border-radius:10px;padding:0 14px;background:var(--acc);color:var(--bg);font:600 14px system-ui,sans-serif;cursor:pointer}
button.plain{background:transparent;color:var(--ink);border:1px solid var(--line)}
label{display:block;font-size:13px;color:var(--mut);margin:10px 0 4px}
input,select,textarea{width:100%;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px;font:14px system-ui,sans-serif}
textarea{min-height:90px;font-family:ui-monospace,monospace}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}
#status{min-height:22px;color:var(--acc);margin:8px 0}
[hidden]{display:none!important}
</style></head><body><main>
<h1>Kite Cloud admin</h1>
<p id="lead">Loading…</p>
<div id="signin"></div>
<section id="app" hidden>
<div class="row" style="margin-bottom:12px"><span class="pill" id="users"></span><span class="pill" id="secret"></span>
<button id="add" type="button">Add provider</button><button id="refresh" class="plain" type="button">Refresh</button></div>
<form id="form" class="card" hidden>
<h2 id="formTitle">Add provider</h2>
<label>Type</label><select id="preset"></select>
<label>Name</label><input id="name" maxlength="60" placeholder="e.g. DeepSeek account 1">
<label>Endpoint (OpenAI-compatible)</label><input id="baseUrl" inputmode="url" placeholder="https://…/v1">
<label>API key <span id="keyNote"></span></label><input id="key" type="password" autocomplete="off" placeholder="Paste the key">
<label>Models: one per line. "kite-name" or "kite-name = provider-model-id"</label>
<textarea id="models" placeholder="deepseek-chat&#10;kimi = moonshotai/kimi-k2"></textarea>
<div class="grid">
<div><label>Requests / minute (0 = no limit)</label><input id="rpm" type="number" min="0"></div>
<div><label>At once (0 = no limit)</label><input id="concurrency" type="number" min="0"></div>
<div><label>Tokens / day (0 = no limit)</label><input id="dailyTokens" type="number" min="0"></div>
<div><label>Priority (lower first)</label><input id="priority" type="number" min="0"></div>
</div>
<label><input id="enabled" type="checkbox" style="width:auto"> Enabled</label>
<div class="row" style="margin-top:12px"><button type="submit">Save</button><button id="cancel" class="plain" type="button">Cancel</button></div>
</form>
<div id="list"></div>
</section>
<div id="status" role="status"></div>
</main>
<script src="${base}/@clerk/ui@1/dist/ui.browser.js" crossorigin="anonymous"></script>
<script src="${base}/@clerk/clerk-js@6/dist/clerk.browser.js" data-clerk-publishable-key="${publishableKey}" crossorigin="anonymous"></script>
<script>
(async () => {
  const PRESETS = [
    ["Custom", ""], ["OpenRouter", "https://openrouter.ai/api/v1"], ["DeepSeek", "https://api.deepseek.com/v1"],
    ["Moonshot (Kimi)", "https://api.moonshot.ai/v1"], ["Z.ai (GLM)", "https://api.z.ai/api/paas/v4"],
    ["Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai"], ["Groq", "https://api.groq.com/openai/v1"],
    ["OpenAI", "https://api.openai.com/v1"], ["Anthropic", "https://api.anthropic.com/v1"],
    ["Mistral", "https://api.mistral.ai/v1"], ["Together", "https://api.together.xyz/v1"], ["Cerebras", "https://api.cerebras.ai/v1"],
  ];
  const $ = (id) => document.getElementById(id);
  const say = (text) => { $("status").textContent = text || ""; };
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  let editing = null;
  for (const [label, url] of PRESETS) $("preset").append(el("option", { value: url, textContent: label }));
  $("preset").onchange = () => { if ($("preset").value) $("baseUrl").value = $("preset").value; };
  try { await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } }); }
  catch { $("lead").textContent = "Sign-in could not load. Reload the page."; return; }
  const clerk = window.Clerk;
  let shown = null;
  const show = () => {
    const signedIn = !!clerk.user;
    if (signedIn === shown) return;
    shown = signedIn;
    if (!signedIn) { $("app").hidden = true; $("lead").textContent = "Sign in with the owner account."; clerk.mountSignIn($("signin"), { forceRedirectUrl: location.href }); return; }
    clerk.unmountSignIn($("signin"));
    load();
  };
  const api = async (method, path, body) => {
    const res = await fetch(path, { method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + await clerk.session.getToken() }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error?.message || "Failed (" + res.status + ")"), { data });
    return data;
  };
  async function load() {
    say("Loading…");
    try {
      const data = await api("GET", "/v1/admin/providers");
      $("lead").textContent = "Model providers. Kite tries them by priority and skips one that is busy, out of its limits or failing.";
      $("users").textContent = data.users + " users";
      $("secret").textContent = data.secretReady ? "keys encrypted" : "PROVIDER_KEY_SECRET missing";
      $("secret").className = "pill " + (data.secretReady ? "ok" : "bad");
      $("app").hidden = false;
      render(data.providers);
      say("");
    } catch (error) {
      $("app").hidden = true;
      $("lead").textContent = error.message;
      say("");
    }
  }
  function render(providers) {
    $("list").replaceChildren(...(providers.length ? providers.map(card) : [el("p", { textContent: "No providers yet. Tap Add provider." })]));
  }
  function card(p) {
    const h = p.health || {};
    const state = !p.enabled ? ["off", "bad"] : h.pausedFor ? ["paused " + h.pausedFor + "s: " + h.reason, "bad"] : ["ready", "ok"];
    const limits = [p.rpm ? p.rpm + "/min" : "", p.concurrency ? p.concurrency + " at once" : "", p.dailyTokens ? fmt(p.dailyTokens) + " tokens/day" : ""].filter(Boolean).join(" · ") || "no limits";
    const result = el("div", { className: "mut" });
    return el("div", { className: "card" },
      el("div", { className: "row" }, el("h2", { textContent: p.name }), el("span", { className: "pill " + state[1], textContent: state[0] }), el("span", { className: "pill", textContent: "priority " + p.priority })),
      el("p", { textContent: p.baseUrl + " · key …" + p.keyHint }),
      el("p", { textContent: "Models: " + p.models.map((m) => m.id === m.upstream ? m.id : m.id + " → " + m.upstream).join(", ") }),
      el("p", { textContent: "Limits: " + limits + " · today " + p.today.requests + " requests, " + fmt(p.today.tokens) + " tokens · now " + (h.active || 0) + " running, " + (h.lastMinute || 0) + " in the last minute" }),
      result,
      el("div", { className: "row" },
        el("button", { type: "button", textContent: "Test", onclick: async () => { result.textContent = "Testing…"; try { const r = await api("POST", "/v1/admin/providers/" + p.id + "/test", {}); result.textContent = (r.ok ? "Works: " + r.model + " replied \\"" + r.reply + "\\"" : "Not working: " + r.message) + " (" + r.ms + " ms)"; } catch (e) { result.textContent = e.message; } } }),
        el("button", { type: "button", className: "plain", textContent: "Edit", onclick: () => edit(p) }),
        el("button", { type: "button", className: "plain", textContent: p.enabled ? "Turn off" : "Turn on", onclick: () => save({ ...p, models: p.models, enabled: !p.enabled }) }),
        el("button", { type: "button", className: "plain", textContent: "Delete", onclick: async () => { if (!confirm("Delete " + p.name + "?")) return; await api("DELETE", "/v1/admin/providers/" + p.id); load(); } }),
      ));
  }
  function edit(p) {
    editing = p || null;
    $("formTitle").textContent = p ? "Edit " + p.name : "Add provider";
    $("preset").value = PRESETS.some(([, url]) => url === p?.baseUrl) ? p.baseUrl : "";
    $("name").value = p?.name || ""; $("baseUrl").value = p?.baseUrl || "";
    $("key").value = ""; $("keyNote").textContent = p ? "(empty = keep …" + p.keyHint + ")" : "";
    $("models").value = p ? p.models.map((m) => m.id === m.upstream ? m.id : m.id + " = " + m.upstream).join("\\n") : "";
    $("rpm").value = p?.rpm ?? 10; $("concurrency").value = p?.concurrency ?? 5; $("dailyTokens").value = p?.dailyTokens ?? 0;
    $("priority").value = p?.priority ?? 100; $("enabled").checked = p ? p.enabled : true;
    $("form").hidden = false; $("name").focus();
  }
  async function save(p) {
    say("Saving…");
    try { await api("POST", "/v1/admin/providers", p); $("form").hidden = true; await load(); say("Saved."); }
    catch (error) { say(error.message); }
  }
  $("add").onclick = () => edit(null);
  $("cancel").onclick = () => { $("form").hidden = true; };
  $("refresh").onclick = load;
  $("form").onsubmit = (event) => {
    event.preventDefault();
    save({ id: editing?.id, name: $("name").value, baseUrl: $("baseUrl").value, key: $("key").value, models: $("models").value,
      rpm: $("rpm").value, concurrency: $("concurrency").value, dailyTokens: $("dailyTokens").value, priority: $("priority").value, enabled: $("enabled").checked });
  };
  function fmt(n) { return n >= 1e9 ? (n / 1e9).toFixed(1) + "B" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n); }
  clerk.addListener(show);
  show();
})();
</script>
</body></html>`;
}
