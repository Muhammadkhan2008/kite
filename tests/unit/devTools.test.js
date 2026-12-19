import { describe, expect, it } from "vitest";
import {
	docker,
	envFileContent,
	github,
	ollama,
	parseRepo,
	parseServer,
	ssh,
} from "../../src/devTools/scripts.js";

describe("dev tools parsers", () => {
	it("reads repos in several forms", () => {
		expect(parseRepo("cli/cli")).toBe("cli/cli");
		expect(parseRepo("https://github.com/cli/cli.git")).toBe("cli/cli");
		expect(parseRepo("git@github.com:cli/cli")).toBe("cli/cli");
		expect(parseRepo("not a repo")).toBeNull();
	});

	it("reads servers with and without ports", () => {
		expect(parseServer("root@1.2.3.4")).toEqual({
			user: "root",
			host: "1.2.3.4",
			port: 22,
		});
		expect(parseServer("dev@box.example.com:2222").port).toBe(2222);
		expect(parseServer("ssh me@host -p 2200")).toEqual({
			user: "me",
			host: "host",
			port: 2200,
		});
		expect(parseServer("host-only")).toBeNull();
		expect(parseServer("a@b; rm -rf /")).toBeNull();
	});
});

describe("dev tools scripts", () => {
	it("never puts the token in the script", () => {
		const script = github.login("/data/kite-token-1.env");
		expect(script).toContain("gh auth login --with-token");
		expect(script).toContain("rm -f '/data/kite-token-1.env'");
		expect(script).not.toMatch(/ghp_/);
		expect(envFileContent("ghp_a'b")).toBe(
			"export KITE_TOKEN='ghp_a'\"'\"'b'\n",
		);
	});

	it("quotes user input", () => {
		expect(github.clone("a/b")).toContain("gh repo clone 'a/b'");
		expect(ollama.pull("x'; reboot")).toContain(
			"ollama pull 'x'\"'\"'; reboot'",
		);
		expect(docker.login("/f", "me")).toContain("docker login -u 'me'");
	});

	it("uses the port only when it is not 22", () => {
		const server = { user: "u", host: "h", port: 22 };
		expect(ssh.connect(server)).toMatch(/ssh 'u@h'$/);
		expect(ssh.connect({ ...server, port: 2222 })).toMatch(
			/ssh -p 2222 'u@h'$/,
		);
		expect(docker.useServer({ ...server, port: 2222 })).toContain(
			"DOCKER_HOST='ssh://u@h:2222'",
		);
	});
});

describe("install anything", () => {
	it("keeps only safe package names", async () => {
		const { installPackages } = await import("../../src/devTools/scripts.js");
		expect(installPackages("python3, py3-pip")).toBe(
			"kite-install python3 py3-pip",
		);
		expect(installPackages("ffmpeg; rm -rf /")).toBeNull();
		expect(installPackages("-f")).toBeNull();
		expect(installPackages("  ")).toBeNull();
	});
});
