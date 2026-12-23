// @vitest-environment happy-dom
import tag from "html-tag-js";
import { beforeEach, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("components/toast", () => ({ default: toast }));
globalThis.tag = tag;

class Sound extends EventTarget {
	paused = true;
	duration = Number.NaN;
	currentTime = 0;
	src = "";
	async play() {
		this.paused = false;
		if (this.broken) {
			this.error = { code: 4 };
			throw Object.assign(new Error("No source"), {
				name: "NotSupportedError",
			});
		}
		this.dispatchEvent(new Event("play"));
	}
	pause() {
		this.paused = true;
		this.dispatchEvent(new Event("pause"));
	}
	load() {}
	removeAttribute() {
		this.src = "";
	}
}
globalThis.Audio = Sound;
const { default: AudioPlayer } = await import("components/audioPlayer");

let player;
let shown;
beforeEach(() => {
	toast.mockClear();
	const container = document.createElement("div");
	player = new AudioPlayer(container);
	shown = () =>
		container.querySelector(".play-btn .pause") ? "pause" : "play";
	player.tap = () => container.querySelector(".play-btn").click();
	player.tapTimeline = () => container.querySelector(".timeline").click();
});

it("shows what the sound does, also when the phone stops it", async () => {
	player.tap();
	expect(shown()).toBe("pause");
	player.audio.pause();
	expect(shown()).toBe("play");
	player.tap();
	expect(player.audio.paused).toBe(false);
});

it("says when a sound cannot be played", async () => {
	player.audio.broken = true;
	player.tap();
	await vi.waitFor(() => expect(toast).toHaveBeenCalled());
	expect(shown()).toBe("play");
});

it("waits with jumping until the length is known", () => {
	player.tapTimeline();
	expect(player.audio.currentTime).toBe(0);
	player.updateProgress();
	expect(player.elements.progress.el.style.width).toBe("0%");
});

it("frees the sound when its tab closes", () => {
	const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
	player.loadTrack("blob:1");
	player.cleanup();
	expect(revoke).toHaveBeenCalledWith("blob:1");
	expect(player.audio.src).toBe("");
});
