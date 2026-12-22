import { expect, it } from "vitest";
import toTerminalPath from "../../src/utils/terminalPath";

const FILES = "/data/user/0/com.kite.editor/files";
const KITE = "content://com.kite.editor.documents/tree";
const PHONE = "content://com.android.externalstorage.documents/tree";

it.each([
	["file:///storage/emulated/0/My App", "/storage/emulated/0/My App"],
	["file:///sdcard/app/", "/sdcard/app"],
	[`file://${FILES}/public`, "/public"],
	[`file://${FILES}/public/it's/`, "/public/it's"],
	[`file:///data/data/com.kite.editor/files/public/a`, "/public/a"],
	[`file:///data/user/10/com.kite.editor/files/public/a`, "/public/a"],
	[`file://${FILES}/alpine`, "/"],
	[`file://${FILES}/alpine/etc`, "/etc"],
	[`${PHONE}/primary%3Acode`, "/sdcard/code"],
	[`${PHONE}/primary%3A::primary:code/a b`, "/sdcard/code/a b"],
	[`${PHONE}/1A2B-3C4D%3A::1A2B-3C4D:code`, "/storage/1A2B-3C4D/code"],
	[`${KITE}/${encodeURIComponent(`${FILES}/public`)}`, "/public"],
	[
		`${KITE}/${encodeURIComponent(`${FILES}/public`)}::${FILES}/public/a b`,
		"/public/a b",
	],
])("%s is %s in the terminal", (url, path) => {
	expect(toTerminalPath(url)).toBe(path);
});

it.each([
	undefined,
	`file://${FILES}`,
	`file://${FILES}/public-2`,
	`file://${FILES}/chats`,
	"file:///system/bin",
	"sftp://me@host/home",
	"content://com.google.android.apps.docs.documents/tree/acc%3D1",
	`${KITE}/${encodeURIComponent(`${FILES}/chats`)}`,
])("the terminal does not reach %s", (url) => {
	expect(toTerminalPath(url)).toBeNull();
});
