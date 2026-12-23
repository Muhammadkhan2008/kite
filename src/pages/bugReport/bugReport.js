import "./bugReport.scss";
import fsOperation from "fileSystem";
import Page from "components/page";
import toast from "components/toast";
import actionStack from "lib/actionStack";
import brand from "lib/brand";
import config from "lib/config";
import logger from "lib/logger";
import Url from "utils/Url";

const LOG_LINES = 120;

/**
 * Offline bug report: the user describes the problem, Kite adds device info
 * and the recent log, and the report leaves through the system share sheet.
 */
export default function BugReport() {
	const page = Page(strings.bug_report || "Report a bug");
	page.classList.add("bug-report-page");

	const summary = (
		<textarea
			className="bug-report-input"
			rows="6"
			placeholder="What happened? What did you expect? Steps to reproduce…"
		/>
	);
	const withDevice = <input type="checkbox" checked />;
	const withLog = <input type="checkbox" checked />;

	page.body = (
		<main className="main scroll bug-report">
			<p className="bug-report-lead">
				Describe the problem. Nothing is sent automatically: you choose where
				the report goes.
			</p>
			{summary}
			<label className="bug-report-option">
				{withDevice}
				<span>
					<strong>Device info</strong>
					<small>App version, Android version, device model</small>
				</span>
			</label>
			<label className="bug-report-option">
				{withLog}
				<span>
					<strong>Recent log</strong>
					<small>Last {LOG_LINES} lines of the app log</small>
				</span>
			</label>
			<div className="bug-report-actions">
				<button type="button" className="primary" onclick={share}>
					<span className="icon share" aria-hidden="true" />
					Share report
				</button>
				<button type="button" onclick={copy}>
					<span className="icon copy" aria-hidden="true" />
					Copy
				</button>
			</div>
		</main>
	);

	actionStack.push({ id: "bug-report", action: page.hide });
	page.onhide = () => actionStack.remove("bug-report");
	app.append(page);
	return page;

	async function share() {
		const report = await buildReport();
		if (!report) return;
		if (window.system?.shareText) {
			system.shareText(
				report,
				() => {},
				() => copyText(report),
			);
			return;
		}
		copyText(report);
	}

	async function copy() {
		const report = await buildReport();
		if (report) copyText(report);
	}

	async function buildReport() {
		const text = summary.value.trim();
		if (!text) {
			toast("Describe the problem first");
			summary.focus();
			return "";
		}
		const parts = [`${brand.name} bug report`, "", text];
		if (withDevice.checked) parts.push("", "## Device", await deviceInfo());
		if (withLog.checked) parts.push("", "## Recent log", await recentLog());
		return parts.join("\n");
	}
}

function copyText(text) {
	if (window.Bridge?.clipboard) Bridge.clipboard.copy(text);
	else navigator.clipboard?.writeText(text);
	toast(strings["copied to clipboard"] || "Copied to clipboard");
}

async function deviceInfo() {
	const app = await nativeInfo("getAppInfo");
	const webview = await nativeInfo("getWebviewInfo");
	return [
		`App: ${app.label || brand.name} ${app.versionName || BuildInfo?.version || ""} (${app.versionCode || ""})`,
		`Package: ${app.packageName || BuildInfo?.packageName || ""}`,
		`Android: ${window.device?.version || "unknown"}`,
		`Device: ${window.device?.manufacturer || ""} ${window.device?.model || ""}`.trim(),
		`WebView: ${webview.versionName || "unknown"}`,
		`Screen: ${screen.width}x${screen.height} @${window.devicePixelRatio}x`,
		`Language: ${navigator.language}`,
	].join("\n");
}

function nativeInfo(method) {
	return new Promise((resolve) => {
		if (!window.system?.[method]) return resolve({});
		system[method](
			(info) => resolve(info || {}),
			() => resolve({}),
		);
	});
}

async function recentLog() {
	try {
		await logger.flush();
		const file = fsOperation(Url.join(DATA_STORAGE, config.LOG_FILE_NAME));
		if (!(await file.exists())) return "(no log yet)";
		const log = await file.readFile("utf8");
		return log.trimEnd().split("\n").slice(-LOG_LINES).join("\n");
	} catch (error) {
		console.error("Unable to read the log", error);
		return "(log unavailable)";
	}
}
