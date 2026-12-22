// A picture for the agent, with the pretend provider.
const { closeAll } = require("../app.cjs");

module.exports = [
	{
		id: "AI-7",
		title:
			"A pasted screenshot reaches the model, small, and stays in the chat",
		async run(kite) {
			const { js, provider } = kite;
			await closeAll(js);
			provider.play([{ text: "I see a red button." }]);
			await js(
				`if (!$(".ai-input")?.offsetParent) { acode.exec("ai-chat"); await until(() => $(".ai-input")?.offsetParent, 10000); }
				const canvas = document.createElement("canvas");
				canvas.width = 1440;
				canvas.height = 3040;
				const pen = canvas.getContext("2d");
				pen.fillStyle = "white";
				pen.fillRect(0, 0, 1440, 3040);
				pen.fillStyle = "red";
				pen.fillRect(300, 1200, 840, 300);
				const blob = await new Promise((done) => canvas.toBlob(done, "image/png"));
				// Kite replaces window.File: a real one comes from another page.
				const { File: Native } = document.body.appendChild(document.createElement("iframe")).contentWindow;
				const files = new DataTransfer();
				files.items.add(new Native([blob], "screen.png", { type: "image/png" }));
				$(".ai-input").dispatchEvent(new ClipboardEvent("paste", { clipboardData: files, bubbles: true, cancelable: true }));
				await until(() => $(".ai-pictures img"), 15000);
				$(".ai-input").value = "What do you see?";
				$(".ai-input").dispatchEvent(new Event("input", { bubbles: true }));
				return 1;`,
			);
			const tray = kite.shot("picture-chosen");
			await js(
				`$(".ai-send").click();
				await until(() => $(".ai-messages").innerText.includes("I see a red button."), 40000);
				await sleep(500);
				return 1;`,
			);
			const { content } = provider.requests
				.at(-1)
				.body.messages.findLast(({ role }) => role === "user");
			const url = content.find?.(({ type }) => type === "image_url")?.image_url
				.url;
			if (!url) throw new Error(JSON.stringify(content).slice(0, 800));
			const [, type, data] = /^data:(.*?);base64,(.*)$/.exec(url);
			const seen = await js(
				`const picture = new Image();
				picture.src = data;
				await picture.decode();
				const canvas = document.createElement("canvas");
				canvas.width = picture.width;
				canvas.height = picture.height;
				const pen = canvas.getContext("2d");
				pen.drawImage(picture, 0, 0);
				const [red, green] = pen.getImageData(picture.width / 2, picture.height * 0.44, 1, 1).data;
				return { width: picture.width, height: picture.height, red, green, inChat: $$(".ai-messages img").length, left: $$(".ai-pictures img").length };`,
				url,
			);
			const answer = { type, letters: data.length, ...seen };
			const good =
				seen.height <= 1568 && seen.red > 200 && seen.green < 60 && !seen.left;
			if (!good || !seen.inChat) throw new Error(JSON.stringify(answer));
			return { ...answer, shots: [tray, kite.shot("picture-answered")] };
		},
	},
];
