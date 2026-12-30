import { quote } from "lib/alpine";
import { runShell } from "./commandTool";

const NAME = {
	type: "string",
	description: "Short name for it, like api or web",
};
const DIR = '"$HOME/.kite/run"';

/** Programs that go on running on the VM after the command ends. */
export default [
	{
		name: "background_start",
		description:
			"Start a program on the VM that goes on running, such as a dev server, and show its first lines. Its output goes into a log.",
		risk: "command",
		parameters: {
			type: "object",
			properties: {
				name: NAME,
				command: {
					type: "string",
					description: "Shell command, started in the workspace folder",
				},
				port: {
					type: "integer",
					description: "Port it will answer on: waits until it does",
				},
			},
			required: ["name", "command"],
		},
		title: ({ name, command }) => `Start ${name}: ${command}`,
		commandOf: ({ command }) => command,
		run: ({ name, command, port }, context) =>
			runShell(start(plain(name), command, Number(port) || 0), {
				...context,
				timeout: 60,
			}),
	},
	{
		name: "background_log",
		description:
			"Newest output of a program started with background_start and whether it still runs. Without a name: all of them.",
		risk: "read",
		parameters: {
			type: "object",
			properties: {
				name: NAME,
				lines: { type: "integer", description: "How many. Default 60" },
			},
		},
		title: ({ name }) => (name ? `Log of ${name}` : "Programs in background"),
		run: ({ name, lines = 60 }, context) =>
			runShell(
				name
					? `cd ${DIR} && ${state(plain(name))}; tail -n ${Math.round(Number(lines)) || 60} ${plain(name)}.log`
					: `cd ${DIR} 2>/dev/null || { echo "Nothing was started yet"; exit 0; }; for f in *.pid; do [ -e "$f" ] || continue; n=\${f%.pid}; if kill -0 "$(cat "$f")" 2>/dev/null; then echo "$n runs: $(cat "$n.cmd")"; else echo "$n ended"; fi; done`,
				context,
			),
	},
	{
		name: "background_stop",
		description:
			"Stop a program that was started with background_start, with everything it started.",
		risk: "command",
		parameters: {
			type: "object",
			properties: { name: NAME },
			required: ["name"],
		},
		title: ({ name }) => `Stop ${name}`,
		commandOf: ({ name }) => `stop ${name} and what it started`,
		run: ({ name }, context) => runShell(stop(plain(name)), context),
	},
].map((tool) => ({ ...tool, icon: "cloud", isFor: ({ vm }) => !!vm }));

function start(name, command, port) {
	return `mkdir -p ${DIR} && at=${DIR}/${name}
if [ -e "$at.pid" ] && kill -0 "$(cat "$at.pid")" 2>/dev/null; then echo "${name} runs already: $(cat "$at.cmd"). Stop it first with background_stop."; exit 1; fi
${port ? `if ss -ltn 2>/dev/null | grep -q '[:.]${port} '; then echo "Port ${port} is busy already:"; ss -ltnp | grep '[:.]${port} '; exit 1; fi` : ""}
printf %s ${quote(command)} > "$at.cmd"
setsid nohup "$(command -v bash || echo sh)" -c ${quote(command)} > "$at.log" 2>&1 < /dev/null &
echo $! > "$at.pid"
i=0
while [ $i -lt ${port ? 40 : 2} ]; do
	sleep 1; i=$((i+1))
	kill -0 "$(cat "$at.pid")" 2>/dev/null || { echo "${name} ended at once:"; tail -n 60 "$at.log"; exit 1; }
	${port ? `if ss -ltn | grep -q '[:.]${port} '; then echo "Port ${port} answers after $i s"; break; fi` : ":"}
done
${port ? `ss -ltn | grep -q '[:.]${port} ' || echo "Nothing answers on port ${port} yet"` : ""}
echo "${name} runs"; tail -n 40 "$at.log"`;
}

function state(name) {
	return `if kill -0 "$(cat ${name}.pid)" 2>/dev/null; then echo "${name} runs"; else echo "${name} does not run"; fi`;
}

/** setsid made it the leader of its own group. */
function stop(name) {
	return `cd ${DIR} && pid=$(cat ${name}.pid) || { echo "There is no program ${name}"; exit 1; }
if kill -0 -- "-$pid" 2>/dev/null; then
	kill -- "-$pid"
	for i in 1 2 3 4 5; do kill -0 -- "-$pid" 2>/dev/null || break; sleep 1; done
	kill -9 -- "-$pid" 2>/dev/null
	echo "${name} stopped"
else echo "${name} had ended already"; fi
rm -f ${name}.pid ${name}.cmd`;
}

function plain(name) {
	const clean = String(name).trim();
	if (/^[\w][\w.-]{0,40}$/.test(clean)) return clean;
	throw new Error("name may only have letters, digits, dots, _ and -");
}
