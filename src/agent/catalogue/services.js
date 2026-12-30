import { maybe, name, num, option, path, raw, sh, text, tool } from "./kit";

const VM = { on: "vm" };
const SERVICE = name("Name of the service, like nginx");
const sys = (toolName, description, step, words) =>
	tool(
		toolName,
		description,
		{ service: SERVICE },
		({ service }) =>
			/^(stop|disable)/.test(step)
				? sh`sudo -n systemctl ${raw(step)} ${service} && echo "${raw(step.split(" ")[0] === "stop" ? "Stopped" : "Stopped, and it does not start by itself")}"`
				: sh`sudo -n systemctl ${raw(step)} ${service}; systemctl --no-pager --lines=5 status ${service}`,
		{ ...VM, words },
	);

export default [
	tool(
		"service_list",
		"Services that run, or that failed",
		{},
		() =>
			sh`systemctl list-units --type=service --state=running,failed --no-pager --plain`,
		{ ...VM, reads: true, words: "systemd systemctl" },
	),
	tool(
		"service_status",
		"Whether a service runs, with its last lines",
		{ service: SERVICE },
		({ service }) => sh`systemctl --no-pager --lines=20 status ${service}`,
		{ ...VM, words: "systemd" },
	),
	sys("service_start", "Start a service", "start", "systemd"),
	sys("service_stop", "Stop a service", "stop", "systemd"),
	sys("service_restart", "Restart a service", "restart", "systemd reload"),
	sys(
		"service_on_boot",
		"Start a service now and after every restart of the VM",
		"enable --now",
		"systemd enable",
	),
	sys(
		"service_not_on_boot",
		"Stop a service and do not start it by itself any more",
		"disable --now",
		"systemd disable",
	),
	tool(
		"service_log",
		"Lines a service wrote",
		{
			service: SERVICE,
			lines: num("How many", 80),
			since: maybe(text("Like 10 minutes ago")),
		},
		({ service, lines, since }) =>
			sh`sudo -n journalctl --no-pager -u ${service} -n ${lines} ${option("--since", since)}`,
		{ ...VM, words: "journalctl logs" },
	),
	tool(
		"service_create",
		"Make a program of the project a service: it runs in the background, comes back after a crash and starts with the VM",
		{
			service: name("Name of the new service"),
			command: text("The command, with the full path of the program"),
			folder: path("Folder it runs in, full path"),
			description: text("One line that says what it is", "Made with Kite"),
			env_file: maybe(path("File with NAME=value lines, full path")),
		},
		({ service, command, folder, description, env_file }) => {
			const line = (value) => String(value).replace(/\s*\n\s*/g, " ");
			/** systemd takes full paths only. */
			const full = (value) =>
				/^[/~]/.test(value) ? line(value) : `@HERE@/${line(value)}`;
			const unit = `[Unit]
Description=${line(description)}
After=network-online.target
Wants=network-online.target

[Service]
User=@USER@
WorkingDirectory=${full(folder)}
${env_file ? `EnvironmentFile=${full(env_file)}\n` : ""}ExecStart=${line(command)}
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
`;
			return sh`file=${`/etc/systemd/system/${service}.service`}; [ ! -e "$file" ] || { echo "$file is there already"; exit 1; }; printf %s ${unit} | sed "s|@USER@|$(id -un)|; s|@HERE@|$PWD|" | sudo -n tee "$file" && sudo -n systemctl daemon-reload && sudo -n systemctl enable --now ${service} && sleep 2; systemctl --no-pager --lines=15 status ${service}`;
		},
		{ ...VM, words: "systemd daemon deploy production" },
	),
	tool(
		"service_remove",
		"Stop a service and delete its file",
		{ service: SERVICE },
		({ service }) =>
			sh`sudo -n systemctl disable --now ${service}; sudo -n rm -- ${`/etc/systemd/system/${service}.service`} && sudo -n systemctl daemon-reload`,
		{ ...VM, words: "systemd delete" },
	),
	tool(
		"timer_list",
		"Timers of the system and when they run next",
		{},
		() => sh`systemctl list-timers --all --no-pager`,
		{ ...VM, reads: true, words: "schedule" },
	),
	tool(
		"cron_list",
		"Commands that run on a schedule",
		{},
		() => sh`crontab -l`,
		{ ...VM, words: "schedule" },
	),
	tool(
		"cron_add",
		"Run a command on a schedule",
		{
			when: text("Five fields, like 0 3 * * *"),
			command: text("The command, with full paths"),
		},
		({ when, command }) => {
			const line = `${when} ${command}`.replace(/\s*\n\s*/g, " ");
			return sh`{ crontab -l 2>/dev/null; printf '%s\n' ${line}; } | crontab - && crontab -l`;
		},
		{ ...VM, words: "schedule daily" },
	),
	tool(
		"cron_remove",
		"Take lines with a text off the schedule",
		{ contains: text("Text in the line") },
		({ contains }) =>
			sh`crontab -l | grep -vF -e ${contains} | crontab - ; crontab -l`,
		{ ...VM, words: "schedule delete" },
	),
	tool(
		"slow_boot",
		"What takes long when the VM starts",
		{},
		() => sh`systemd-analyze; systemd-analyze blame --no-pager | head -n 20`,
		{ ...VM, reads: true },
	),
];
