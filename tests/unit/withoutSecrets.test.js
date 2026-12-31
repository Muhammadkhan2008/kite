import withoutSecrets from "agent/withoutSecrets";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { disk } = vi.hoisted(() => ({ disk: new Map() }));
vi.mock("fileSystem", () => ({
	default: (url) => ({
		async lsDir() {
			return [...disk.keys()]
				.filter((it) => it.startsWith(`${url}/`))
				.map((it) => ({ name: it.slice(url.length + 1), url: it }))
				.filter((it) => !it.name.includes("/"));
		},
		async readFile() {
			if (!disk.has(url)) throw new Error("not found");
			return disk.get(url);
		},
	}),
}));
vi.mock("lib/openFolder", () => ({ addedFolder: [] }));

const workspace = {
	url: "file:///sdcard/shop",
	name: "shop",
	terminalPath: "/sdcard/shop",
};
const ENV = [
	"# local",
	"STRIPE_KEY='sk_live_51abcDEF'",
	"export DB=postgres://sam:hunter22@db.local/shop",
	"APP_NAME=shop",
	"PORT=3000",
	"",
].join("\n");

/** One call with its result, sent to Kite Cloud. */
async function sent(name, args, content, place = workspace) {
	const [call, answer] = await withoutSecrets(
		[
			{ role: "assistant", content: "", toolCalls: [{ id: "1", name, args }] },
			{ role: "tool", results: [{ id: "1", name, content }] },
		],
		place,
	);
	return { args: call.toolCalls[0].args, content: answer.results[0].content };
}

describe("what Kite Cloud gets of secrets", () => {
	beforeEach(() => {
		disk.clear();
		disk.set("file:///sdcard/shop/.env", ENV);
		disk.set("file:///sdcard/shop/index.js", "listen(3000)");
	});

	it("leaves out a secret file another provider read or wrote before", async () => {
		const read = await sent("read_file", { path: "api/key.pem" }, "1\tMIIEow");
		expect(read.content).toMatch(/^\[Left out/);
		const several = { path: "index.js", more_paths: ["api/key.pem"] };
		const both = await sent("read_file", several, "listen\n1\tMIIEow");
		expect(both.content).toMatch(/^\[Left out/);
		const wrote = await sent(
			"write_file",
			{ path: ".env", content: "STRIPE_KEY=sk_live_51abcDEF" },
			"Wrote .env (1 lines)",
		);
		expect(JSON.stringify(wrote)).not.toContain("sk_live");
		expect(wrote.content).toBe("Wrote .env (1 lines)");
		const other = await sent("read_file", { path: "index.js" }, "listen(3000)");
		expect(other.content).toBe("listen(3000)");
	});

	it("shows that it wrote a secret file, so the model does not write it again", async () => {
		const env = await sent(
			"write_file",
			{
				path: "noor/.env",
				content: `# Shop\nADMIN_PASSWORD="first line\nsecond line"\nPORT=80\n`,
			},
			"Wrote noor/.env (4 lines)",
		);
		expect(env.args.content).toBe(
			"# Shop\nADMIN_PASSWORD=•••\n•••\nPORT=•••\n",
		);
		const pem = await sent(
			"edit_file",
			{ path: "key.pem", old_text: "MIIEfirst", new_text: "MIIEsecond" },
			"Edited key.pem",
		);
		expect(pem.args.new_text).toContain("It was written");
		expect(JSON.stringify(pem)).not.toMatch(/MIIEsecond|MIIEfirst/);
	});

	it.each([
		["cat .env", ENV],
		["env", "STRIPE_KEY=sk_live_51abcDEF\nAPP_NAME=shop\nHOME=/root"],
		["grep -rn . .env*", `.env:2:STRIPE_KEY='sk_live_51abcDEF'`],
		["node start.js", "Using sk_live_51abcDEF and hunter22@db.local on 3000"],
	])("hides values of .env files that `%s` prints", async (command, output) => {
		const { content } = await sent(
			"run_command",
			{ command },
			`exit code: 0 (in /sdcard/shop)\n${output}`,
		);
		expect(content).toMatch(/^exit code: 0/);
		expect(content).not.toMatch(/sk_live/);
		if (command !== "node start.js") {
			expect(content).toContain("STRIPE_KEY=•••");
			expect(content).not.toMatch(/APP_NAME=shop|hunter22/);
		} else expect(content).toContain("on 3000");
	});

	it("hides a login inside an address wherever it shows up", async () => {
		const { content } = await sent(
			"run_command",
			{ command: "node start.js" },
			"exit code: 1 (in /sdcard/shop)\nrefused: postgres://sam:hunter22@db.local/shop",
		);
		expect(content).toBe("exit code: 1 (in /sdcard/shop)\nrefused: •••");
	});

	it("hides the token in the address of a Git remote", async () => {
		const token = "ghp_0123456789abcdef";
		for (const login of [token, `x-access-token:${token}`]) {
			const { content } = await sent(
				"run_command",
				{ command: "git remote -v" },
				`origin\thttps://${login}@github.com/sam/shop.git (fetch)`,
			);
			expect(content).toBe(
				"origin\thttps://•••@github.com/sam/shop.git (fetch)",
			);
		}
		const file = await sent("read_file", { path: ".git/config" }, "1\t[core]");
		expect(file.content).toMatch(/^\[Left out/);
		const plain = "See https://user:pass@example.com and https://a.b/@sam";
		expect((await sent("read_file", { path: "a.md" }, plain)).content).toBe(
			plain,
		);
	});

	it("reads .env files in other folders that a command names", async () => {
		disk.set("file:///sdcard/shop/api/.env.local", "MAIL_PASS=letmein99\n");
		for (const command of [
			"cat api/.env.local",
			"cat /sdcard/shop/api/.env.local",
		]) {
			const { content } = await sent(
				"run_command",
				{ command },
				"exit code: 0 (in /sdcard/shop)\nMAIL_PASS=letmein99",
			);
			expect(content).toContain("MAIL_PASS=•••");
		}
	});

	it.each([
		"cut -d= -f2 /home/sam/shop/api/.env",
		"cd /home/sam/shop/api && cut -d= -f2 .env",
		"cd api && node start.js .env",
	])("hides them on a VM too: %s", async (command) => {
		disk.set("sftp://profile-1/home/sam/shop/api/.env", ENV);
		const { content } = await sent(
			"run_command",
			{ command },
			"exit code: 0 (in /home/sam/shop on AWS)\nsk_live_51abcDEF ok",
			{
				url: "sftp://profile-1/home/sam/shop",
				name: "shop",
				terminalPath: null,
				vm: { folder: "/home/sam/shop" },
			},
		);
		expect(content).toMatch(/^exit code: 0.*\n••• ok$/);
	});

	it.each([
		["cd api && cut -d= -f2 .env.local", "letmein99"],
		["cd 'api' && npm start", "letmein99", "with .env.local loaded"],
		["cd /sdcard/shop/api; grep PASS .env.local", "MAIL_PASS=letmein99"],
		["cat api/.env.old", "MAIL_PASS=letmein99"],
	])("knows the folder a command goes to: %s", async (command, output) => {
		disk.set("file:///sdcard/shop/api/.env.local", "MAIL_PASS=letmein99\n");
		const { content } = await sent(
			"run_command",
			{ command: `${command} # .env.local` },
			`exit code: 0 (in /sdcard/shop)\n${output}`,
		);
		expect(content).not.toContain("letmein99");
		expect(content).toMatch(/^exit code: 0/);
	});

	it.each([
		"cat ~/other/.env",
		"cut -d= -f2 /srv/other/.env",
		"cat ../other/.env",
		"base64 .env",
		"od -c ./.env",
		"git show HEAD~3:.env",
		"git show main:config/.env",
	])("leaves out what `%s` prints", async (command) => {
		const { content } = await sent(
			"run_command",
			{ command },
			"exit code: 0 (in /sdcard/shop)\nc2tfbGl2ZV8= old-value",
		);
		expect(content).toMatch(/^exit code: 0.*\n\[Left out.*\]$/);
	});

	it("leaves secret files out of a diff, and only them", async () => {
		const diff = (name, line) =>
			`diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n@@ -1 +1 @@\n-${line}\n+new\n`;
		const { content } = await sent(
			"run_command",
			{ command: "git show" },
			`commit 1\n${diff("a.js", "old()")}${diff("api/.env", "KEY=before")}${diff("k.pem", "MIIE")}${diff("b.js", "gone()")}`,
		);
		expect(content).toContain("-old()");
		expect(content).toContain("-gone()");
		expect(content).toContain("diff --git a/api/.env b/api/.env\n[Left out");
		expect(content).not.toMatch(/before|MIIE/);
	});

	it("shows what a search found that steps over secret files", async () => {
		const { content } = await sent(
			"run_command",
			{
				command:
					"grep -rn --exclude-dir=.docker --exclude='.env*' --exclude='*.pem' --exclude=id_rsa price .",
			},
			"exit code: 0 (in /sdcard/shop)\nsrc/a.js:1:price()",
		);
		expect(content).toContain("src/a.js:1:price()");
	});

	it("leaves out private keys", async () => {
		const key =
			"-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----";
		const named = await sent(
			"run_command",
			{ command: "cat ~/.ssh/id_ed25519" },
			`exit code: 0 (in /sdcard/shop)\nAAAAB3`,
		);
		expect(named.content).toMatch(/^exit code: 0.*\n\[Left out/);
		const printed = await sent(
			"run_command",
			{ command: "make" },
			`a\n${key}\nb`,
		);
		expect(printed.content).toMatch(/^a\n\[Left out.*\]\nb$/);
	});

	it("leaves out the selection in a secret file, and its search results", async () => {
		const editor = await sent(
			"get_editor_state",
			{},
			"file: .env (unsaved changes)\ncursor line: 2\nselection:\nKEY=1\nB=2",
		);
		expect(editor.content).toMatch(
			/^file: \.env.*\ncursor line: 2\n\[Left out/,
		);
		const found = await sent(
			"search_text",
			{ query: "key" },
			"Searched 2 files.\n.env:2: STRIPE_KEY=x\nsrc/a.js:1: const key = 1",
		);
		expect(found.content).toBe("Searched 2 files.\nsrc/a.js:1: const key = 1");
		const [user] = await withoutSecrets(
			[
				{
					role: "user",
					content:
						"Fix it\n\n[Context from Kite]\nProject files:\n.env\n\nEditor: file: .env\ncursor line: 1\nselection:\nTOKEN=abc",
				},
			],
			workspace,
		);
		expect(user.content).toContain("Fix it");
		expect(user.content).not.toContain("TOKEN=abc");
	});

	it("does not change ordinary code or the kept conversation", async () => {
		const messages = [
			{ role: "user", content: "Set PORT = 3000 in a.js; const url = b=c" },
			{ role: "assistant", content: "Done", toolCalls: [] },
		];
		const before = JSON.stringify(messages);
		const copy = await withoutSecrets(messages, workspace);
		expect(JSON.stringify(messages)).toBe(before);
		expect(copy[0].content).toContain("const url = b=c");
	});
});
