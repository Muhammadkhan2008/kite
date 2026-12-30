import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fakeSsh from "../helpers/fakeSsh";

vi.mock("lib/kiteOpen", () => ({ openRequestReader: () => (text) => text }));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
const { capture, start } = await import("vm/remote");
const { default: outputReader } = await import("vm/outputReader");
const { default: commandTool } = await import("agent/commandTool");
const { default: checkVm, describeVm } = await import("vm/checkVm");

let home;
let vm;
beforeEach(() => {
	home = mkdtempSync(path.join(tmpdir(), "vm-"));
	const folder = path.join(home, "my app's");
	mkdirSync(folder);
	vm = { id: "profile-1", name: "box", address: "me@1.2.3.4", folder };
	globalThis.sftp = fakeSsh({ HOME: home });
});
afterEach(() => {
	rmSync(home, { recursive: true });
	delete globalThis.sftp;
});

const run = (command, context = {}, args = {}) =>
	commandTool.run(
		{ command, ...args },
		{ workspace: { name: "app", terminalPath: null, vm }, ...context },
	);
const alive = (pid) => {
	try {
		return !/^Z/.test(
			execFileSync("ps", ["-o", "stat=", "-p", pid], { encoding: "utf8" }),
		);
	} catch {
		return false;
	}
};

describe("commands on a VM", () => {
	it("run in its folder and return output and exit code", async () => {
		const live = [];
		const answer = await run(`echo "it's $PWD"; echo bad >&2; exit 3`, {
			onOutput: (text) => live.push(text),
		});
		expect(answer).toBe(
			`exit code: 3 (in ${vm.folder} on box)\nit's ${vm.folder}\nbad`,
		);
		expect(live.join("")).toBe(`it's ${vm.folder}\nbad\n`);
	});

	it("keep every byte that is text, and no colours", async () => {
		const { output } = await capture(
			vm,
			`printf '\\033[31mred\\033[0m اردو \\0 end'`,
		);
		expect(output).toBe("red اردو  end");
	});

	it("do not run when the folder is missing", async () => {
		rmSync(vm.folder, { recursive: true });
		await expect(run(`touch ${home}/ran`)).rejects.toThrow(
			/Nothing was run: the folder .* does not exist/,
		);
		expect(existsSync(`${home}/ran`)).toBe(false);
	});

	it("end after their time", async () => {
		const { done } = await start(vm, "sleep 30", { timeout: 1 });
		expect(await done).toBe(124);
	});

	it("really end on Stop, also what they started", async () => {
		const stop = new AbortController();
		let output = "";
		const answer = run("sh -c 'echo pid=$$; sleep 60; :' & wait", {
			signal: stop.signal,
			onOutput(text) {
				output += text;
				if (output.includes("\n")) stop.abort();
			},
		});
		await expect(answer).rejects.toMatchObject({ name: "AbortError" });
		await expect(answer).rejects.not.toHaveProperty("unconfirmed");
		expect(alive(/pid=(\d+)/.exec(output)[1])).toBe(false);
	});

	it("do not wait for what goes on in the background", async () => {
		const began = Date.now();
		const answer = await run("setsid sleep 20 & echo started");
		expect(answer).toContain("started");
		expect(Date.now() - began).toBeLessThan(5000);
		expect(sftp.running).toBe(0);
	});

	it("say when the connection was lost, or never came", async () => {
		const answer = run("sleep 20");
		setTimeout(() => sftp.cut(), 200);
		await expect(answer).rejects.toThrow(
			/connection to "box" was lost .*timed out.*may still be running/,
		);
		sftp.refuses = { code: "HOST_KEY_CHANGED" };
		await expect(run("ls")).rejects.toThrow(/Nothing was run.*not trusted/);
		sftp.refuses = "Could not connect: Authentication failed";
		await expect(run("ls")).rejects.toThrow(/me@1.2.3.4.*Authentication/);
	});
});

it("reads notes that arrive in pieces", () => {
	const notes = [];
	const read = outputReader("WORD", (note) => notes.push(note));
	const text = "a\0WORD:12\0b\0\0c\0WO";
	let output = "";
	for (const letter of text) output += read(btoa(letter));
	expect(output).toBe("abc");
	for (const letter of "x\0WORD=0\0") output += read(btoa(letter));
	expect(output).toBe("abcWOx");
	expect(notes).toEqual([":12", "=0"]);
});

it("looks at the machine and makes the agent's folder", async () => {
	vm.folder = path.join(home, "kite");
	const facts = await checkVm(vm);
	expect(existsSync(vm.folder)).toBe(true);
	expect(facts).toMatchObject({ home, admin: expect.any(String) });
	expect(facts.memory).toMatch(/GB$/);
	expect(describeVm({ ...facts, admin: "no" })).toContain("sudo");
});
