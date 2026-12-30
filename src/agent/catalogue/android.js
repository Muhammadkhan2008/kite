import {
	flag,
	maybe,
	name,
	num,
	oneOf,
	option,
	path,
	raw,
	sh,
	text,
	tool,
} from "./kit";

const KITE = {
	on: "phone",
	needs: "kite-apk",
	timeout: 600,
	words: "android apk app",
};
const ADB = { on: "vm", needs: "adb", words: "android phone device" };
const APP = name("Package of the app, like com.shop.app");
/** adb of one device when more are connected. */
const adb = (toolName, description, params, command) =>
	tool(
		toolName,
		description,
		{ ...params, device: maybe(name("Which device, when there are more")) },
		(args) => sh`adb ${option("-s", args.device)} ${command(args)}`,
		ADB,
	);

export default [
	tool(
		"apk_setup",
		"Get the small Android builder of Kite, a download of about 240 MB, once",
		{},
		() => sh`kite-apk setup --yes`,
		KITE,
	),
	tool(
		"apk_new",
		"Start an Android app",
		{
			kind: oneOf(["web", "java", "kotlin"], "What it is made of", "web"),
			folder: path("New folder"),
		},
		({ kind, folder }) => sh`kite-apk new ${kind} ${folder}`,
		KITE,
	),
	tool(
		"apk_build",
		"Build the APK of an app made with apk_new",
		{ folder: path("Its folder", ".") },
		({ folder }) => sh`kite-apk build ${folder}`,
		KITE,
	),
	tool(
		"apk_content",
		"Biggest parts of an APK",
		{ path: path("The APK") },
		({ path }) => sh`unzip -lv ${path} | sort -k3 -rn | head -n 30`,
		{ reads: true, needs: "unzip", words: "android size" },
	),
	tool(
		"apk_signature",
		"Who signed an APK",
		{ path: path("The APK") },
		({ path }) =>
			sh`if command -v apksigner >/dev/null; then apksigner verify --print-certs ${path}; else keytool -printcert -jarfile ${path}; fi`,
		{ words: "android certificate" },
	),
	tool(
		"android_strings",
		"Texts of an Android app that a language lacks",
		{
			res: path("The app's res folder", "app/src/main/res"),
			language: name("Like ur or es"),
		},
		({ res, language }) =>
			sh`t=$(mktemp -d); grep -oE 'name="[^"]+"' ${`${res}/values/strings.xml`} | sort > "$t/all"; grep -oE 'name="[^"]+"' ${`${res}/values-${language}/strings.xml`} | sort > "$t/has"; comm -23 "$t/all" "$t/has"; rm -rf "$t"`,
		{ reads: true, words: "translation localization" },
	),
	tool(
		"sdk_packages",
		"Parts of the Android SDK that are installed",
		{},
		() => sh`sdkmanager --list_installed`,
		{ on: "vm", needs: "sdkmanager", words: "android" },
	),
	tool(
		"sdk_install",
		"Install a part of the Android SDK",
		{ package: name("Like platforms;android-35") },
		(args) => sh`yes | sdkmanager ${args.package} | tail -n 5`,
		{ on: "vm", needs: "sdkmanager", timeout: 600, words: "android" },
	),
	tool(
		"adb_devices",
		"Android phones and emulators that are connected",
		{},
		() => sh`adb devices -l`,
		ADB,
	),
	adb(
		"adb_install",
		"Install an APK on a device",
		{ path: path("The APK") },
		({ path }) => sh`install -r ${path}`,
	),
	adb(
		"adb_start_app",
		"Open an app on a device",
		{ app: APP },
		({ app }) =>
			sh`shell monkey -p ${app} -c android.intent.category.LAUNCHER 1`,
	),
	adb(
		"adb_log",
		"Newest lines of a device's log",
		{ lines: num("How many", 200), only_errors: maybe(flag("Only errors")) },
		({ lines, only_errors }) =>
			sh`logcat -d -t ${lines} ${raw(only_errors ? "'*:E'" : "")}`,
	),
	adb(
		"adb_remove_app",
		"Remove an app and its data from a device",
		{ app: APP },
		({ app }) => sh`uninstall ${app}`,
	),
	adb(
		"adb_screenshot",
		"A picture of a device's screen",
		{ to: path("New PNG file") },
		({ to }) => sh`exec-out screencap -p > ${to} && ls -l ${to}`,
	),
	adb(
		"adb_text",
		"Type into a device",
		{ words: text("Letters and digits") },
		({ words }) =>
			sh`shell input text ${`'${words.replace(/ /g, "%s").replaceAll("'", `'\\''`)}'`}`,
	),
	adb(
		"adb_tap",
		"Tap on a device's screen",
		{ x: num("From the left"), y: num("From the top") },
		({ x, y }) => sh`shell input tap ${x} ${y}`,
	),
];
