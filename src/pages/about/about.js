import "./about.scss";
import KiteLogo from "components/kiteLogo";
import Page from "components/page";
import alert from "dialogs/alert";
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
							{platform.isIOS ? "WebKit" : "Webview"} {webviewVersionName}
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
				<a href="#" className="info-item" onclick={showLicense}>
					<div className="info-item-icon">
						<span className="icon code"></span>
					</div>
					<div className="info-item-text">
						Based on Acode (MIT License)
						<div className="info-item-subtext">
							Copyright (c) Foxbiz Software Pvt. Ltd. and contributors
						</div>
					</div>
				</a>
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

function showLicense(e) {
	e.preventDefault();
	alert(
		"MIT License",
		`<p>Kite is built on the open source Acode editor.</p><p>Copyright (c) 2020 Foxdebug (Ajit Kumar), Foxbiz Software Pvt. Ltd. and contributors</p><p>${MIT_TEXT}</p>`,
	);
}

const MIT_TEXT =
	'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:</p><p>The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.</p><p>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
