import gatewayTab from "./consoleUi/gateway.js";
import gatewayFindPart from "./consoleUi/gatewayFind.js";
import gatewayKeysPart from "./consoleUi/gatewayKeys.js";
import logTab from "./consoleUi/log.js";
import modelPickerPart from "./consoleUi/modelPicker.js";
import overviewTab from "./consoleUi/overview.js";
import plansTab from "./consoleUi/plans.js";
import providersTab from "./consoleUi/providers.js";
import settingsTab from "./consoleUi/settings.js";
import consoleShell from "./consoleUi/shell.js";
import teamTab from "./consoleUi/team.js";
import userDetailPart from "./consoleUi/userDetail.js";
import usersTab from "./consoleUi/users.js";

/**
 * The founder console (/admin): overview, users, team, providers, settings
 * and the change log. Signs in with Clerk and talks to /v1/admin/*. The tab
 * scripts are plain functions sent to the browser as their source. Every
 * stored value is shown with textContent, never parsed as HTML.
 * @param {{frontendApi: string, publishableKey: string}} clerk
 */
export default function adminPage({ frontendApi, publishableKey }) {
	const base = `https://${frontendApi}/npm`;
	const makers = { overviewTab, usersTab, plansTab, teamTab, providersTab, gatewayTab, settingsTab, logTab, userDetailPart, modelPickerPart, gatewayKeysPart, gatewayFindPart };
	const script = `(${consoleShell})({ ${Object.entries(makers)
		.map(([name, make]) => `${name.replace(/Tab$|Part$/, "")}: ${make}`)
		.join(", ")} });`;
	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Kite Cloud console</title>
<style>
:root{color-scheme:dark;--bg:#232936;--card:#2b3242;--ink:#e7eaf0;--mut:#a0a8b8;--line:#39414f;--acc:#ff7a5c;--ok:#6fcf97;--bad:#ff6b6b}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif;padding:16px}
main{max-width:760px;margin:0 auto}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:0 0 6px}
p{margin:0 0 8px}.mut,#lead{color:var(--mut)}.small{font-size:12px;overflow-wrap:anywhere}.warn{color:var(--acc);font-weight:600}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 12px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 10px}
.pill{font-size:12px;border:1px solid var(--line);border-radius:99px;padding:2px 8px;color:var(--mut)}
.pill.ok{color:var(--ok);border-color:var(--ok)}.pill.bad{color:var(--bad);border-color:var(--bad)}
button{min-height:40px;border:0;border-radius:10px;padding:0 14px;background:var(--acc);color:var(--bg);font:600 14px system-ui,sans-serif;cursor:pointer}
button.plain{background:transparent;color:var(--ink);border:1px solid var(--line)}button.danger{color:var(--bad)}
button:disabled{opacity:.4;cursor:default}
label{display:block;font-size:13px;color:var(--mut);margin:10px 0 4px}
input,select,textarea{width:100%;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px;font:14px system-ui,sans-serif}
textarea{min-height:90px;font-family:ui-monospace,monospace}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}
#tabs{display:flex;gap:6px;overflow-x:auto;margin:12px 0;scrollbar-width:none}
#tabs .tab{flex:none;background:transparent;color:var(--mut);border:1px solid var(--line)}
#tabs .tab.on{background:var(--acc);color:var(--bg);border-color:var(--acc)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:10px;margin:0 0 12px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}
.tile b{display:block;font-size:22px}.tile span{color:var(--mut);font-size:13px}
.bars{display:flex;align-items:flex-end;gap:6px;height:120px;margin:0 0 10px}
.bar{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}
.bar i{display:block;width:100%;min-height:2px;background:var(--acc);border-radius:4px 4px 0 0}
.bar i.fail{background:var(--bad);min-height:0;border-radius:4px 4px 0 0}.bar i.fail+i{border-radius:0}
.bar span{font-size:11px;color:var(--mut);min-height:16px}
h3{font-size:14px;margin:12px 0 4px;color:var(--mut)}.split{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid var(--line);padding:4px 0}
.split span:first-child{overflow-wrap:anywhere}.split span:last-child{text-align:right;flex:none;max-width:60%}
.limits{overflow:hidden;border-top:1px solid var(--line);margin-top:10px;padding-top:6px}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px}.dot.ok{background:var(--ok)}.dot.bad{background:var(--bad)}
#status{position:fixed;left:12px;right:12px;bottom:12px;max-width:736px;margin:0 auto;padding:10px 14px;border-radius:10px;background:var(--card);border:1px solid var(--acc);color:var(--ink);z-index:5}#status:empty{display:none}body{padding-bottom:72px}
[hidden]{display:none!important}
.row2{margin:10px 0}.meter{height:8px;border-radius:99px;background:var(--bg);overflow:hidden;margin:4px 0 8px}.meter i{display:block;height:100%;background:var(--acc)}.meter.full i{background:var(--bad)}
.checks{display:flex;flex-wrap:wrap;gap:4px 14px}.checks label{margin:0;display:flex;gap:6px;align-items:center;min-height:32px;color:var(--ink)}.checks input{width:auto;flex:none}
.picks{max-height:260px;overflow-y:auto;border:1px solid var(--line);border-radius:10px;padding:6px 10px;margin:8px 0 0}.picks label{width:100%;overflow-wrap:anywhere}
</style></head><body><main>
<h1>Kite Cloud console</h1>
<p id="lead">Loading…</p>
<div id="signin"></div>
<section id="app" hidden>
<div id="tabs" role="tablist"></div>
<div class="row"><button id="refresh" class="plain" type="button">Refresh</button><button id="signout" class="plain" type="button">Sign out</button></div>
<div id="view"></div>
</section>
<div id="status" role="status"></div>
</main>
<script src="${base}/@clerk/ui@1/dist/ui.browser.js" crossorigin="anonymous"></script>
<script src="${base}/@clerk/clerk-js@6/dist/clerk.browser.js" data-clerk-publishable-key="${publishableKey}" crossorigin="anonymous"></script>
<script>
${script}
</script>
</body></html>`;
}
