/**
 * The page the phone opens to sign in to Kite Cloud with Clerk. After
 * sign-in it shows the code from the phone and asks before linking.
 * The code is read from the address in the browser, never written into
 * the HTML, so nothing from the request is echoed into the page.
 * @param {{frontendApi: string, publishableKey: string}} clerk
 */
export default function signinPage({ frontendApi, publishableKey }) {
	const base = `https://${frontendApi}/npm`;
	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Sign in to Kite Cloud</title>
<style>
:root{color-scheme:dark;--bg:#232936;--card:#2b3242;--ink:#e7eaf0;--mut:#a0a8b8;--line:#39414f;--acc:#ff7a5c}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;padding:20px}
main{width:100%;max-width:420px}
h1{font-size:26px;margin:0 0 6px}
p{color:var(--mut);margin:0 0 16px}
.code{font:700 28px/1.2 ui-monospace,monospace;letter-spacing:3px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;text-align:center;margin:0 0 16px}
button{width:100%;min-height:52px;border:0;border-radius:12px;background:var(--acc);color:var(--bg);font:700 17px system-ui,sans-serif;cursor:pointer}
button.plain{background:transparent;color:var(--mut);border:1px solid var(--line);margin-top:10px;font-weight:500}
button:disabled{opacity:.6}
#status{min-height:24px;margin-top:12px;color:var(--acc)}
[hidden]{display:none!important}
</style></head><body><main>
<h1>Kite Cloud</h1>
<p id="lead">Loading sign-in…</p>
<div id="signin"></div>
<section id="approve" hidden>
<p>Check that this code matches the one in Kite on your phone.</p>
<p><b>Did someone send you this link? Do not link.</b> Their Kite would then use your account.</p>
<div class="code" id="code"></div>
<button id="allow" type="button">Link Kite to <span id="who">my account</span></button>
<button id="switch" class="plain" type="button">Use another account</button>
</section>
<div id="status" role="status"></div>
</main>
<script src="${base}/@clerk/ui@1/dist/ui.browser.js" crossorigin="anonymous"></script>
<script src="${base}/@clerk/clerk-js@6/dist/clerk.browser.js" data-clerk-publishable-key="${publishableKey}" crossorigin="anonymous"></script>
<script>
(async () => {
  const $ = (id) => document.getElementById(id);
  const code = (new URLSearchParams(location.search).get("code") || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);
  const say = (text) => { $("status").textContent = text; };
  if (!code) { $("lead").textContent = "Open this page from Kite: Settings › AI › Kite Cloud › Sign in."; return; }
  try {
    await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
  } catch (error) {
    $("lead").textContent = "Sign-in could not load. Check your connection and reload.";
    return;
  }
  const clerk = window.Clerk;
  let mounted = false;
  let shown = null;
  const show = () => {
    const signedIn = !!clerk.user;
    if (signedIn === shown) return;
    shown = signedIn;
    if (!signedIn) {
      $("approve").hidden = true;
      $("lead").textContent = "Sign in to use the Kite agent without your own API key.";
      if (!mounted) clerk.mountSignIn($("signin"), { forceRedirectUrl: location.href, signUpForceRedirectUrl: location.href });
      mounted = true;
      return;
    }
    if (mounted) clerk.unmountSignIn($("signin"));
    mounted = false;
    $("lead").textContent = "Signed in. One more step.";
    $("code").textContent = code;
    $("who").textContent = name() || "my account";
    $("approve").hidden = false;
  };
  const name = () => {
    const u = clerk.user;
    return (u && (u.username || u.fullName || u.primaryEmailAddress?.emailAddress)) || "";
  };
  clerk.addListener(() => show());
  show();
  $("switch").onclick = async () => { await clerk.signOut(); say(""); show(); };
  $("allow").onclick = async () => {
    $("allow").disabled = true;
    say("Linking…");
    try {
      const token = await clerk.session.getToken();
      const res = await fetch("/v1/auth/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ userCode: code, name: name() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || "Linking failed.");
      $("approve").hidden = true;
      $("lead").textContent = "Done. Go back to Kite: it signs in by itself.";
      say("");
    } catch (error) {
      say(error.message);
      $("allow").disabled = false;
    }
  };
})();
</script>
</body></html>`;
}
