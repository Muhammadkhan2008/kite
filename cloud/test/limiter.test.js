import { expect, it } from "vitest";
import limiter from "../src/limiter.js";

const from = (ip) => new Request("https://kite.test/", { headers: { "cf-connecting-ip": ip } });

it("counts each visitor's requests per route and minute", () => {
	let time = 0;
	const { allow } = limiter({ now: () => time });
	expect([1, 2, 3].map(() => allow(from("1.2.3.4"), "start", 2))).toEqual([true, true, false]);
	expect(allow(from("1.2.3.5"), "start", 2)).toBe(true);
	expect(allow(from("1.2.3.4"), "poll", 2)).toBe(true);
	time = 60000;
	expect(allow(from("1.2.3.4"), "start", 2)).toBe(true);
});

it("counts all addresses of one IPv6 connection as one visitor", () => {
	const { allow } = limiter({ now: () => 0 });
	const asked = [1, 2, 3].map((end) => allow(from(`2001:db8:1:2:3:4:5:${end}`), "start", 2));
	expect(asked).toEqual([true, true, false]);
	expect(allow(from("2001:db8:1:3:3:4:5:1"), "start", 2)).toBe(true);
});
