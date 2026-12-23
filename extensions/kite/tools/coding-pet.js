// Coding Pet: a small friend that walks along the bottom of the screen and
// cheers when you save.
const ID = "kite.tools.pet";
const WIDTH = 40;
const PETS = [
	["🐱", "Cat"],
	["🐶", "Dog"],
	["🦊", "Fox"],
	["🐼", "Panda"],
	["🐧", "Penguin"],
	["🐢", "Turtle"],
	["🦖", "Dino"],
];
const WORDS = [
	"❤️",
	"You got this!",
	"Nice code!",
	"Coffee? ☕",
	"Bug? Squash it!",
];

const style = document.createElement("style");
style.textContent = `.kite-pet{position:fixed;left:0;z-index:90;font-size:30px;line-height:1;user-select:none;transition:transform .26s linear}
.kite-pet .body{display:block}
.kite-pet.walk .body{animation:kite-pet-bob .5s steps(2) infinite}
.kite-pet.flip .face{display:block;transform:scaleX(-1)}
.kite-pet .bubble{position:absolute;bottom:36px;left:0;font-size:12px;white-space:nowrap;background:var(--popup-background-color,#222);color:var(--popup-text-color,#fff);padding:4px 8px;border-radius:10px;border:1px solid var(--border-color)}
.kite-pet.right .bubble{left:auto;right:0}
@keyframes kite-pet-bob{50%{transform:translateY(-4px)}}`;

let pet = null;
let timer = null;
let x = WIDTH;
let direction = 1;

if (window.acode) {
	acode.setPluginInit(ID, () => {
		document.head.append(style);
		const saved = localStorage.getItem("kite.pet") || PETS[0][0];
		if (saved !== "off") show(saved);
		acode.addCommand({
			name: "kite-coding-pet",
			description: "Coding pet: choose or hide",
			requiresView: false,
			exec: choose,
		});
	});
	acode.setPluginUnmount(ID, () => {
		hide();
		style.remove();
		acode.removeCommand("kite-coding-pet");
	});
}

async function choose() {
	const choice = await acode.select("Coding pet", [
		...PETS.map(([emoji, name]) => [emoji, `${emoji}  ${name}`]),
		["off", "Hide pet"],
	]);
	if (!choice) return;
	localStorage.setItem("kite.pet", choice);
	if (choice === "off") hide();
	else show(choice);
}

function show(emoji) {
	hide();
	pet = document.createElement("div");
	pet.className = "kite-pet walk";
	const $body = document.createElement("span");
	const $face = document.createElement("span");
	$body.className = "body";
	$face.className = "face";
	$face.textContent = emoji;
	$body.append($face);
	pet.append($body);
	pet.onclick = () => say(WORDS[Math.floor(Math.random() * WORDS.length)]);
	document.body.append(pet);
	place();
	timer = setInterval(step, 260);
	editorManager.on("save-file", cheer);
}

function hide() {
	clearInterval(timer);
	editorManager.off("save-file", cheer);
	pet?.remove();
	pet = null;
}

function cheer() {
	say("Saved! 🎉");
}

function say(text) {
	if (!pet) return;
	pet.querySelector(".bubble")?.remove();
	const $bubble = document.createElement("span");
	$bubble.className = "bubble";
	$bubble.textContent = text;
	pet.append($bubble);
	setTimeout(() => $bubble.remove(), 1800);
}

function step() {
	if (document.hidden) return;
	const isResting = Math.random() < 0.15;
	pet.classList.toggle("walk", !isResting);
	if (!isResting) {
		x += direction * (8 + Math.random() * 10);
		if (Math.random() < 0.05) direction *= -1;
	}
	place();
}

/** Stands on the row of quick tools, so that no button is under it. */
function place() {
	const max = window.innerWidth - WIDTH;
	if (x > max) direction = -1;
	if (x < 4) direction = 1;
	x = Math.max(4, Math.min(max, x));
	const floor = document.querySelector("#quick-tools")?.offsetHeight || 0;
	pet.style.bottom = `${floor + 4}px`;
	pet.style.transform = `translateX(${x}px)`;
	pet.classList.toggle("flip", direction < 0);
	pet.classList.toggle("right", x > window.innerWidth / 2);
}
