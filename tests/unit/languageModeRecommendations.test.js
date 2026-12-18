import { beforeEach, describe, expect, it, vi } from "vitest";
import "cm/supportedModes";
import { getModeForPath } from "cm/modelist";
import extensionStore from "lib/extensionStore";
import fileTypeHandler from "lib/fileTypeHandler";
import recommendLanguageModeExtension from "lib/languageModeRecommendations";
import notificationManager from "lib/notificationManager";

vi.mock("lib/notificationManager", () => ({
	default: {
		pushNotification: vi.fn(),
	},
}));

vi.mock("lib/extensionStore", () => ({
	default: { list: vi.fn() },
}));

globalThis.strings = {
	"extension recommendation title": "Extensions available for {extension}",
	"extension recommendation message": "Search for {keyword}",
	"search plugins": "Search plugins",
};

function recommend(filename) {
	recommendLanguageModeExtension(filename, getModeForPath(filename));
}

function storeWith(...descriptions) {
	extensionStore.list.mockResolvedValue(
		descriptions.map((description, index) => ({
			id: `ext-${index}`,
			name: `Extension ${index}`,
			description,
			repository: "owner/repo",
		})),
	);
}

describe("language mode recommendations", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("stays silent for arbitrary extensions without a matching store entry", async () => {
		storeWith("Unrelated helpers");
		for (const filename of ["test.random", "dhd.sdocx", "hdh.glsl"]) {
			recommend(filename);
		}
		await vi.waitFor(() => expect(extensionStore.list).toHaveBeenCalled());
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(notificationManager.pushNotification).not.toHaveBeenCalled();
	});

	it("recommends a language-mode extension listed in the store", async () => {
		storeWith("Syntax highlighting for codenovamode files");
		recommend("test.codenovamode");
		await vi.waitFor(() => {
			expect(notificationManager.pushNotification).toHaveBeenCalledOnce();
		});
	});

	it("recommends an extension for binary documents without a handler", async () => {
		storeWith("Open pdf documents");
		recommend("report.pdf");
		await vi.waitFor(() => {
			expect(notificationManager.pushNotification).toHaveBeenCalledOnce();
		});
	});

	it("stays silent when a handler registers while the lookup is pending", async () => {
		let respond;
		extensionStore.list.mockReturnValue(
			new Promise((resolve) => {
				respond = resolve;
			}),
		);
		recommend("slides.pptx");
		await vi.waitFor(() => expect(extensionStore.list).toHaveBeenCalled());
		fileTypeHandler.registerFileHandler("late-documents", {
			extensions: ["pptx"],
			handleFile: async () => {},
		});
		respond([
			{
				id: "docs",
				name: "Docs",
				description: "pptx viewer",
				repository: "o/r",
			},
		]);
		await new Promise((resolve) => setTimeout(resolve, 0));
		fileTypeHandler.unregisterFileHandler("late-documents");
		expect(notificationManager.pushNotification).not.toHaveBeenCalled();
	});
});
