import settingsPage from "components/settingsPage";
import toast from "components/toast";
import defaultStrings from "lang/en-us.json";

/**
 * Help that works offline: the guide, the FAQs and the bug report all ship
 * with the app and never depend on a website.
 */
export default function help() {
	const items = [
		{
			key: "guide",
			text: "User guide",
			info: "How the agent, terminal and extensions work",
			chevron: true,
		},
		{
			key: "faqs",
			text: strings.faqs,
			info: "Answers to common questions",
			chevron: true,
		},
		{
			key: "bug_report",
			text: "Report a bug",
			info: "Share a report with device info and the recent log",
			chevron: true,
		},
		{
			key: "log",
			text: strings["view log"] || "View log",
			chevron: true,
		},
	];

	const page = settingsPage(strings.help, items, onSelect, "separate", {
		preserveOrder: true,
		pageClassName: "detail-settings-page",
		listClassName: "detail-settings-list",
		groupByDefault: true,
	});
	let opening = false;
	let closed = false;
	page.onClose(() => {
		closed = true;
	});
	page.show();

	async function onSelect(key) {
		if (key === "log") {
			acode.exec("open-log-file");
			return;
		}
		if (opening || closed) return;
		opening = true;
		try {
			await open(key);
		} catch (error) {
			if (closed || !page.getListElement().isConnected) return;
			console.error("Unable to open help", error);
			toast(strings["faqs load failed"] || defaultStrings["faqs load failed"]);
		} finally {
			opening = false;
		}
	}

	async function open(key) {
		if (key === "bug_report") {
			const { default: BugReport } = await import("pages/bugReport/bugReport");
			if (!closed) BugReport();
			return;
		}
		const { default: FAQs } = await import("pages/faqs/faqs");
		if (closed || !page.getListElement().isConnected) return;
		if (key === "faqs") {
			FAQs();
			return;
		}
		const { default: guide } = await import("pages/faqs/guideData");
		if (!closed) FAQs({ title: "User guide", items: guide, id: "guide" });
	}
}
