import refusal from "preview/refusal";
import { describe, expect, it } from "vitest";

describe("what a preview server does not answer", () => {
	it("serves the project to this phone", () => {
		for (const host of [
			undefined,
			"127.0.0.1:8080",
			"localhost",
			"[::1]:3000",
			"my-phone:8080",
		]) {
			const headers = host && { host };
			const request = { path: "/src/app.js", headers };
			expect(refusal(request, "my-phone"), host).toBe("");
		}
	});

	it("keeps secrets and Git's folder back", () => {
		const secrets =
			"/.env /.ENV.local /api/.env //.env /.git/config /sub/.git/HEAD /id_rsa /app.jks /secrets.json";
		for (const path of secrets.split(" ")) {
			expect(refusal({ path }), path).toContain("secret");
		}
		const open = "/.env.example /.github/ci.yml /git/index.html /keys.html /";
		for (const path of open.split(" "))
			expect(refusal({ path }), path).toBe("");
	});

	it("does not answer a website that points its own name at this phone", () => {
		for (const host of [
			"evil.example",
			"127.0.0.1.evil.example:8080",
			"localhost.evil.example",
		]) {
			expect(refusal({ path: "/", headers: { host } })).toContain(host);
		}
	});

	it("stays in the project", () => {
		expect(refusal({ path: "/../other/a.txt" })).toBe("Outside of the project");
	});
});
