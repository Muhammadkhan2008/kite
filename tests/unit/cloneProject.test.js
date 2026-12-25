import { beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ own: [], select: [], prompt: "", busy: "" }));
const clone = vi.hoisted(() => vi.fn());
const alert = vi.hoisted(() => vi.fn());
const select = vi.hoisted(() => vi.fn());
const openFolder = vi.hoisted(() => vi.fn());
const setProject = vi.hoisted(() => vi.fn());
const loader = vi.hoisted(() => ({ create: vi.fn(), destroy: vi.fn() }));
vi.mock("git/clone", () => ({
	default: clone,
	freeName: async (name) => (name === phone.busy ? `${name}-2` : name),
	ownRepos: async () => phone.own,
}));
vi.mock("agent/workspace", () => ({
	kiteFolder: async () => "file:///files/public",
	setProject,
}));
vi.mock("components/toast", () => ({ default: vi.fn() }));
vi.mock("dialogs/alert", () => ({ default: alert }));
vi.mock("dialogs/loader", () => ({ default: loader }));
vi.mock("dialogs/prompt", () => ({
	default: async (title, value, type, { test }) =>
		test(phone.prompt) ? phone.prompt : null,
}));
vi.mock("dialogs/select", () => ({ default: select }));
vi.mock("lib/alpine", () => ({ ensureAlpine: async () => {} }));
vi.mock("lib/openFolder", () => ({ default: openFolder }));
vi.mock("lib/platform", () => ({ default: { localExecution: true } }));
vi.mock("sidebarApps", () => ({ default: { open: vi.fn() } }));

const { default: cloneProject } = await import("git/cloneProject");

beforeEach(() => {
	vi.clearAllMocks();
	Object.assign(phone, { own: [], prompt: "cli/cli", busy: "" });
	loader.create.mockReturnValue({ setMessage: vi.fn() });
	clone.mockResolvedValue("/public/cli");
});

const opened = () => openFolder.mock.calls.map(([url]) => url);

it("clones what was typed and makes it the project", async () => {
	await cloneProject();
	expect(select).not.toHaveBeenCalled();
	expect(clone.mock.calls[0].slice(0, 2)).toEqual([
		"https://github.com/cli/cli",
		"cli",
	]);
	expect(opened()).toEqual(["file:///files/public/cli"]);
	expect(setProject).toHaveBeenCalledWith("file:///files/public/cli");
	expect(loader.destroy).toHaveBeenCalledTimes(2);
});

it("offers the user's own repositories first", async () => {
	phone.own = [
		{ nameWithOwner: "me/app", description: "", visibility: "PRIVATE" },
	];
	select.mockResolvedValueOnce("me/app");
	await cloneProject();
	expect(select.mock.calls[0][1][1]).toMatchObject({
		text: "me/app",
		subText: "private",
	});
	expect(clone.mock.calls[0][0]).toBe("https://github.com/me/app");
	select.mockResolvedValueOnce(undefined);
	await cloneProject();
	expect(clone).toHaveBeenCalledTimes(1);
});

it("opens the one that is there, or makes a second", async () => {
	phone.busy = "cli";
	select.mockResolvedValueOnce("open");
	await cloneProject();
	expect(clone).not.toHaveBeenCalled();
	expect(opened()).toEqual(["file:///files/public/cli"]);
	select.mockResolvedValueOnce("clone");
	await cloneProject();
	expect(clone.mock.calls[0][1]).toBe("cli-2");
	expect(opened()[1]).toBe("file:///files/public/cli-2");
});

it("opens nothing when it was stopped or failed, and says why", async () => {
	clone.mockImplementationOnce(async () => {
		loader.create.mock.calls.at(-1)[2].oncancel();
		return null;
	});
	await cloneProject();
	expect(alert).not.toHaveBeenCalled();
	const refused = Object.assign(new Error("fatal"), { code: "sign-in" });
	clone.mockRejectedValueOnce(refused);
	vi.spyOn(console, "error").mockImplementationOnce(() => {});
	await cloneProject();
	expect(alert.mock.calls[0][1]).toContain("sign in to GitHub in Dev Tools");
	expect(openFolder).not.toHaveBeenCalled();
});
