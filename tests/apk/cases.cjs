// Small projects that kite-apk must refuse with a sentence that says what to
// change. Each case: [name, files, what is said].
const ACTIVITY =
	'<activity android:name=".Main" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity>';
const manifest = (inside = ACTIVITY, root = "") =>
	`<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.example.bad" ${root}><application>${inside}</application></manifest>`;
const main = (body) =>
	`package com.example.bad;\npublic class Main extends android.app.Activity {\n${body}\n}\n`;
const layout = (attributes) =>
	`<TextView xmlns:android="http://schemas.android.com/apk/res/android" android:layout_width="match_parent" android:layout_height="wrap_content" ${attributes}/>`;
const java = (files, body = "") => ({
	"AndroidManifest.xml": manifest(),
	"java/Main.java": main(body),
	...files,
});
const settings = (values) =>
	JSON.stringify({ name: "Web", id: "com.example.web", ...values });

module.exports = [
	["empty", {}, /no AndroidManifest\.xml and no index\.html/],
	[
		"java-error",
		java({}, "int a = missing;"),
		/java\/Main\.java:3: cannot find symbol/,
	],
	[
		"desktop-class",
		java(
			{},
			"Object a = new java.util.logging.Handler[0], b = java.lang.management.ManagementFactory.class;",
		),
		/Android does not have java\.lang\.management\.ManagementFactory/,
	],
	[
		"attribute-typo",
		java({ "res/layout/main.xml": layout('android:txet="Hi"') }),
		/res\/layout\/main\.xml: android:txet="Hi": Android has no attribute "txet"/,
	],
	[
		"attribute-value",
		java({ "res/layout/main.xml": layout('android:textSize="big"') }),
		/res\/layout\/main\.xml: android:textSize="big"/,
	],
	[
		"missing-text",
		java({ "res/layout/main.xml": layout('android:text="@string/hi"') }),
		/res\/layout\/main\.xml: android:text="@string\/hi": there is no string\/hi/,
	],
	[
		"missing-android-resource",
		java({
			"res/layout/main.xml": layout(
				'android:textColor="@android:color/pinkish"',
			),
		}),
		/Android has no color "pinkish"/,
	],
	[
		"broken-xml",
		java({
			"res/layout/main.xml": "<LinearLayout>\n<TextView>\n</LinearLayout>",
		}),
		/res\/layout\/main\.xml:3: /,
	],
	[
		"bad-color",
		java({
			"res/values/a.xml": '<resources><color name="a">red</color></resources>',
		}),
		/"red" is not a value of this kind/,
	],
	[
		"twice",
		java({
			"res/values/a.xml":
				'<resources><string name="a">1</string><string name="a">2</string></resources>',
		}),
		/<string name="a"> is there twice/,
	],
	[
		"file-name",
		java({ "res/drawable/My-Icon.xml": "<shape/>" }),
		/res\/drawable\/My-Icon\.xml: use only small letters/,
	],
	[
		"exported",
		{
			"AndroidManifest.xml": manifest(
				ACTIVITY.replace(' android:exported="true"', ""),
			),
			"java/Main.java": main(""),
		},
		/needs android:exported/,
	],
	[
		"androidx",
		java({
			"app/build.gradle":
				'dependencies {\n  implementation "androidx.appcompat:appcompat:1.7.0"\n}',
		}),
		/app\/build\.gradle needs libraries that kite-apk cannot add: androidx\.appcompat:appcompat:1\.7\.0/,
	],
	[
		"web-id",
		{ "index.html": "", "kite-app.json": settings({ id: "my app" }) },
		/"my app" is not an app id/,
	],
	[
		"web-json",
		{ "index.html": "", "kite-app.json": "{ name: " },
		/kite-app\.json is not valid JSON/,
	],
	[
		"web-outside",
		{ "kite-app.json": settings({ web: "../.." }) },
		/"web" is outside the project/,
	],
	[
		"web-icon",
		{
			"index.html": "",
			"icon.svg":
				'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text>A</text></svg>',
			"kite-app.json": settings({ icon: "icon.svg" }),
		},
		/icon\.svg: <text> cannot become an app icon/,
	],
];
