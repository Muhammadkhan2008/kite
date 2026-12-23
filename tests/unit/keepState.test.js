// @vitest-environment happy-dom
import alsoKeep from "lib/keepState";
import { beforeEach, expect, it, vi } from "vitest";

let files;
let chat;
alsoKeep(() => files());
alsoKeep(() => chat());
const pause = () => document.dispatchEvent(new Event("pause"));
const kept = () => vi.waitFor(() => expect(window.stateKept).toBe(true));

beforeEach(() => {
	window.stateKept = undefined;
	files = vi.fn(async () => {});
	chat = vi.fn();
});

it("tells Android only when everything is kept", async () => {
	let finish;
	files = () => new Promise((resolve) => (finish = resolve));
	pause();
	expect(window.stateKept).toBe(false);
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(chat).toHaveBeenCalledOnce();
	expect(window.stateKept).toBe(false);
	finish();
	await kept();
});

it("goes on when one part fails", async () => {
	const error = vi.spyOn(console, "error").mockImplementation(() => {});
	chat = () => {
		throw new Error("no room");
	};
	pause();
	await kept();
	expect(files).toHaveBeenCalledOnce();
	expect(error).toHaveBeenCalledOnce();
});

it("waits for the newest pause when there are two", async () => {
	const finish = [];
	files = () => new Promise((resolve) => finish.push(resolve));
	pause();
	pause();
	finish[0]();
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(window.stateKept).toBe(false);
	finish[1]();
	await kept();
});
