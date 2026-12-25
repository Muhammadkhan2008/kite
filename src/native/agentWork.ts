import bridge from "./bridge";

export interface AgentAnswer {
	choice: "allow" | "deny" | "stop" | "open";
	/** The id given to ask(). */
	question: string;
}

const call = bridge("AgentWork");

/** Android's side of a running agent task: it stays alive and has notifications. */
export default {
	/** Hears every button and tap on the notifications. */
	listen(listener: (answer: AgentAnswer) => void) {
		call.exec(listener, null, "listen");
	},
	start(text: string) {
		return call("start", [text]);
	},
	/** @param isWaiting the user is asked, so the phone may sleep */
	say(text: string, isWaiting: boolean) {
		return call("say", [text, isWaiting]);
	},
	stop() {
		return call("stop");
	},
	/** @param choices the buttons, in their order */
	ask(
		question: string,
		title: string,
		text: string,
		choices: ("allow" | "deny")[],
	) {
		return call("ask", [question, title, text, choices]);
	},
	tell(title: string, text: string) {
		return call("tell", [title, text]);
	},
	/** Takes the last question or result away. */
	withdraw() {
		return call("withdraw");
	},
};
