import agentWork from "native/agentWork";
import agentStatus from "./agentStatus";

/** Shorter tasks need no notification while Kite is on screen. */
const START_AFTER = 3000;
const MOST_TEXT = 400;
const RESULTS = { done: "The agent is done", failed: "The agent stopped" };

let isStarted = false;
let isPosted = false;
let timer = null;

/**
 * Lets Android know about the agent's task: Kite goes on in the background,
 * and questions and results come as notifications while it is not on screen.
 * @param {() => void} openChat
 */
export default function agentNotices(openChat) {
	agentWork.listen((answer) => heard(answer, openChat));
	agentStatus.onChange(tell);
	document.addEventListener("pause", startNow);
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) startNow();
		tell(agentStatus.current);
	});
}

function tell(status) {
	const { state, text } = status;
	const isRunning = state === "working" || state === "asking";
	if (isRunning && isStarted) {
		run(agentWork.say(short(text), state === "asking"));
	} else if (isRunning) {
		timer ??= setTimeout(startNow, START_AFTER);
	} else {
		stop();
	}
	if (!document.hidden || state === "working") return withdraw();
	if (state === "asking") ask(status);
	else if (RESULTS[state]) {
		post(agentWork.tell(RESULTS[state], short(text)));
	}
}

function ask({ text, question, choices }) {
	const title = "The agent needs your OK";
	post(agentWork.ask(question, title, short(text), choices));
}

function startNow() {
	const { state, text } = agentStatus.current;
	if (isStarted || (state !== "working" && state !== "asking")) return;
	clearTimeout(timer);
	timer = null;
	isStarted = true;
	run(agentWork.start(short(text)));
}

function stop() {
	clearTimeout(timer);
	timer = null;
	if (!isStarted) return;
	isStarted = false;
	run(agentWork.stop());
}

function post(posting) {
	isPosted = true;
	run(posting);
}

function withdraw() {
	if (!isPosted) return;
	isPosted = false;
	run(agentWork.withdraw());
}

function heard({ choice, question }, openChat) {
	const status = agentStatus.current;
	if (choice === "stop") agentStatus.stop();
	else if (choice === "open") openChat();
	else if (status.question === question && status.choices.includes(choice)) {
		status.decide(choice);
	}
}

/** Without a notification the agent works all the same. */
function run(call) {
	call.catch((error) => console.warn("Agent notification:", error));
}

function short(text) {
	return text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT)}…` : text;
}
