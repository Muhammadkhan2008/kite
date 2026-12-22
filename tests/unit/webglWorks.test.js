import { beforeEach, describe, expect, it, vi } from "vitest";

/** A graphics driver that draws what `covers` says; everything else is black. */
function canvasOf(covers) {
	const calls = [];
	const gl = new Proxy(
		{},
		{
			get(_, name) {
				if (name === "readPixels") {
					return (x, y, _w, _h, _format, _type, out) =>
						out.fill(covers(x % 8, y % 8) ? 255 : 0);
				}
				if (name === "getExtension") return () => null;
				if (/^[A-Z_]+$/.test(name)) return name;
				return (...values) => calls.push([name, ...values]);
			},
		},
	);
	return { calls, create: () => ({ getContext: () => gl }) };
}

describe("the graphics driver check of the terminal", () => {
	let webglWorks;
	beforeEach(async () => {
		vi.resetModules();
		webglWorks = (await import("components/terminal/webglWorks")).default;
	});

	it("accepts a driver that draws both triangles", () => {
		const { create, calls } = canvasOf(() => true);
		expect(webglWorks(create)).toBe(true);
		expect(calls.find(([name]) => name === "drawElementsInstanced")).toEqual([
			"drawElementsInstanced",
			"TRIANGLE_STRIP",
			4,
			"UNSIGNED_BYTE",
			0,
			4,
		]);
	});

	it("refuses one that loses the second triangle, and asks only once", () => {
		const half = canvasOf((x, y) => x + y < 8);
		expect(webglWorks(half.create)).toBe(false);
		expect(webglWorks(canvasOf(() => true).create)).toBe(false);
	});

	it("refuses a phone without WebGL 2", () => {
		expect(webglWorks(() => ({ getContext: () => null }))).toBe(false);
	});
});
