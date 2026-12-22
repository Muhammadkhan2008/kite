import "./about.scss";
import KiteLogo from "components/kiteLogo";
import Page from "components/page";
import Reactive from "html-tag-js/reactive";
import actionStack from "lib/actionStack";
import brand from "lib/brand";
import config from "lib/config";
import platform from "lib/platform";
import helpers from "utils/helpers";
export default function AboutInclude() {
	const $page = Page(strings.about.capitalize());
	const webviewVersionName = Reactive("N/A");
	const webviewPackageName = Reactive("N/A");

	$page.classList.add("about-us");
	$page.body = (
		<main id="about-page" className="main scroll">
			{KiteLogo({ size: 96 })}

			<div className="version-info">
				<h1 className="version-title">{brand.name}</h1>
				<div className="version-number">
					Version {BuildInfo.version} ({BuildInfo.versionCode})
				</div>
			</div>

			<div className="info-section">
				{tag(
					platform.isIOS ? "div" : "a",
					"info-item",
					[
						<div className="info-item-icon">
							<span
								className={`icon ${platform.isIOS ? "code" : "googlechrome"}`}
							></span>
						</div>,
						<div className="info-item-text">
							{platform.isIOS ? "WebKit " : "WebView "}
							{webviewVersionName}
							<div className="info-item-subtext">{webviewPackageName}</div>
						</div>,
					],
					platform.isIOS
						? {}
						: {
								href: "#",
								onclick(e) {
									e.preventDefault();
									system.openInBrowser(
										`https://play.google.com/store/apps/details?id=${webviewPackageName.value}`,
									);
								},
							},
				)}
				{legalLink(
					"Privacy",
					"document-locked",
					"What stays here and what leaves the phone",
				)}
				{legalLink(
					"Open-source licences",
					"document-text",
					"The projects Kite contains",
				)}
			</div>
		</main>
	);

	system.getWebviewInfo((res) => {
		webviewPackageName.value = res?.packageName || "N/A";
		webviewVersionName.value = res?.versionName || "N/A";
	});

	actionStack.push({
		id: "about",
		action: $page.hide,
	});

	$page.onhide = function () {
		actionStack.remove("about");
	};

	app.append($page);
	helpers.showAd();
}

function legalLink(title, icon, text) {
	return (
		<button
			type="button"
			className="info-item"
			onclick={async () => {
				const { privacy, licences } = await import("pages/legal");
				if (title === "Privacy") privacy();
				else licences();
			}}
		>
			<div className="info-item-icon">
				<span className={`icon ${icon}`}></span>
			</div>
			<div className="info-item-text">
				{title}
				<div className="info-item-subtext">{text}</div>
			</div>
		</button>
	);
}
