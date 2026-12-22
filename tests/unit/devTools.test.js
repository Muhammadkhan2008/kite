import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	docker,
	envFileContent,
	github,
	huggingface,
	npm,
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
		expect(envFileContent("ghp_a'b")).toBe("KITE_TOKEN='ghp_a'\"'\"'b'\n");
	});

	it("never leaves the token in the terminal, also after a failed login", () => {
		const folder = mkdtempSync(join(tmpdir(), "kite-tokens-"));
		const program = (name, script) => {
			writeFileSync(join(folder, name), `#!/bin/sh\n${script}\n`);
			chmodSync(join(folder, name), 0o755);
		};
		program("git", "exit 0");
		program("ssh", "exit 0");
		const refuse = `[ "$1" = --version ] && exit 0; echo "got $(cat)"; exit 1`;
		program("gh", refuse);
		program("docker", refuse);
		for (const login of [github.login, docker.login]) {
			const envFile = join(folder, "token.env");
			writeFileSync(envFile, envFileContent("ghp_it's"));
			const output = execFileSync(
				"sh",
				["-c", `${login(envFile, "me")}; echo "left: [$KITE_TOKEN]"`],
				{ env: { PATH: `${folder}:${process.env.PATH}` }, encoding: "utf8" },
			);
			expect(output).toBe("got ghp_it's\nleft: []\n");
			expect(existsSync(envFile)).toBe(false);
		}
	});

	it("keeps one token for npm and Hugging Face, and forgets it again", () => {
		const home = mkdtempSync(join(tmpdir(), "kite-tokens-"));
		const env = { HOME: home, PATH: `${home}:${process.env.PATH}` };
		const sh = (command) => execFileSync("sh", ["-c", command], { env });
		const read = (name) => readFileSync(join(home, name), "utf8");
		writeFileSync(join(home, "npm"), "#!/bin/sh\n", { mode: 0o755 });
		writeFileSync(join(home, ".npmrc"), "fund=false\n");
		for (const token of ["npm_1", "npm_2"]) {
			const envFile = join(home, "token.env");
			writeFileSync(envFile, envFileContent(token));
			sh(npm.login(envFile));
			writeFileSync(envFile, envFileContent(token));
			sh(huggingface.login(envFile));
			expect(read(".npmrc")).toBe(
				`fund=false\n//registry.npmjs.org/:_authToken=${token}\n`,
			);
			expect(read(".cache/huggingface/token")).toBe(token);
		}
		sh(npm.logout());
		sh(huggingface.logout());
		expect(read(".npmrc")).toBe("fund=false\n");
		expect(existsSync(join(home, ".cache/huggingface/token"))).toBe(false);
	});

	it("looks a server with its own port up as ssh saves it", () => {
		const server = { user: "u", host: "h", port: 2222 };
		expect(docker.useServer(server)).toContain("ssh-keygen -F '[h]:2222'");
		expect(docker.useServer({ ...server, port: 22 })).toContain(
			"ssh-keygen -F 'h'",
		);
	});

	it("quotes user input", () => {
		expect(github.clone("a/b")).toContain("gh repo clone 'a/b'");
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
