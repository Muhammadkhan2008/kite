// Coding Pet: a small friend that walks along the bottom of the screen and
// cheers when you save.
(() => {
	const ID = "kite.tools.pet";
	const PETS = [["🐱", "Cat"], ["🐶", "Dog"], ["🦊", "Fox"], ["🐼", "Panda"], ["🐧", "Penguin"], ["🐢", "Turtle"], ["🦖", "Dino"]];
	const style = document.createElement("style");
	style.textContent = `.kite-pet{position:fixed;bottom:calc(var(--kite-pet-bottom,64px));left:0;z-index:90;font-size:30px;line-height:1;pointer-events:auto;user-select:none;transition:transform .2s;will-change:left}
.kite-pet.walk{animation:kite-pet-bob .45s ease-in-out infinite}
.kite-pet.flip{transform:scaleX(-1)}
.kite-pet .bubble{position:absolute;bottom:36px;left:50%;transform:translateX(-50%);font-size:12px;white-space:nowrap;background:var(--popup-background-color,#222);color:var(--popup-text-color,#fff);padding:4px 8px;border-radius:10px;border:1px solid var(--border-color)}
.kite-pet.flip .bubble{transform:translateX(-50%) scaleX(-1)}
@keyframes kite-pet-bob{50%{margin-bottom:4px}}`;
	let pet = null;
	let timer = null;
	let x = 40;
	let dir = 1;
	let offSave = null;
	function say(text) {
		if (!pet) return;
		pet.querySelector(".bubble")?.remove();
		const bubble = document.createElement("span");
		bubble.className = "bubble";
		bubble.textContent = text;
		pet.append(bubble);
		setTimeout(() => bubble.remove(), 1800);
	}
	function step() {
		if (!pet) return;
		const max = window.innerWidth - 40;
		if (Math.random() < 0.15) {
			pet.classList.remove("walk");
			return;
		}
		pet.classList.add("walk");
		x += dir * (8 + Math.random() * 10);
		if (x > max || x < 4 || Math.random() < 0.05) dir *= -1;
		x = Math.max(4, Math.min(max, x));
		pet.style.left = `${x}px`;
		pet.classList.toggle("flip", dir < 0);
	}
	function show(emoji) {
		hide();
		pet = document.createElement("div");
		pet.className = "kite-pet walk";
		pet.textContent = emoji;
		pet.onclick = () => say(["❤️", "You got this!", "Nice code!", "Coffee? ☕", "Bug? Squash it!"][Math.floor(Math.random() * 5)]);
		document.body.append(pet);
		timer = setInterval(step, 260);
		const onSave = () => say("Saved! 🎉");
		editorManager.on?.("save-file", onSave);
		offSave = () => editorManager.off?.("save-file", onSave);
		localStorage.setItem("kite.pet", emoji);
	}
	function hide() {
		clearInterval(timer);
		offSave?.();
		pet?.remove();
		pet = null;
	}
	if (!window.acode) return;
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		const saved = localStorage.getItem("kite.pet");
		if (saved && saved !== "off") show(saved);
		acode.addCommand({
			name: "kite-coding-pet",
			description: "Coding pet: choose or hide",
			requiresView: false,
			async exec() {
				const choice = await acode.select("Coding pet", [...PETS.map(([e, n]) => [e, `${e}  ${n}`]), ["off", "Hide pet"]]);
				if (choice === "off") {
					hide();
					localStorage.setItem("kite.pet", "off");
				} else if (choice) show(choice);
				return true;
			},
		});
		if (!saved) show("🐱");
	});
	acode.setPluginUnmount(ID, () => {
		hide();
		style.remove();
		acode.removeCommand("kite-coding-pet");
	});
})();
