import { flag, maybe, name, num, oneOf, option, sh, text, tool } from "./kit";

const READ = { reads: true };
const VM = { on: "vm" };

export default [
	tool(
		"system_info",
		"System, processor, memory, disk and uptime at a glance",
		{},
		() =>
			sh`. /etc/os-release; echo "$PRETTY_NAME, kernel $(uname -r), $(uname -m)"; echo "CPUs: $(nproc)"; awk '/MemTotal|MemAvailable|SwapTotal|SwapFree/ {printf "%s %.0f MB\n", $1, $2/1024}' /proc/meminfo; df -hP . | tail -n 1; uptime`,
		READ,
	),
	tool(
		"cpu_info",
		"Processor and how busy it is",
		{},
		() =>
			sh`grep -m1 -iE 'model name|hardware' /proc/cpuinfo; echo "CPUs: $(nproc)"; cat /proc/loadavg 2>/dev/null || echo "Android does not tell how busy it is"`,
		{ ...READ, words: "load" },
	),
	tool("memory_info", "Free and used memory", {}, () => sh`free -m`, {
		...READ,
		words: "ram swap",
	}),
	tool("disk_space", "Free room on every disk", {}, () => sh`df -hP`, {
		...READ,
		words: "storage",
	}),
	tool(
		"disk_files",
		"How many more files each disk can hold",
		{},
		() => sh`df -iP`,
		{ ...READ, words: "inodes" },
	),
	tool(
		"processes",
		"Running programs, the busiest first",
		{
			by: oneOf(["cpu", "memory"], "Order", "cpu"),
			count: num("How many", 25),
		},
		({ by, count }) =>
			sh`ps -eo pid,ppid,user,pcpu,pmem,etime,comm --sort=${by === "cpu" ? "-pcpu" : "-pmem"} 2>/dev/null | head -n ${count} | grep . || ps -o pid,ppid,user,time,comm`,
		{ ...READ, words: "top htop ps" },
	),
	tool(
		"process_find",
		"Running programs with a word in their command",
		{ word: text("The word") },
		({ word }) =>
			sh`ps -eo pid,user,etime,args | WORD=${word} awk 'NR == 1 || (index($0, ENVIRON["WORD"]) && !/awk/)' | cut -c 1-250`,
		{ words: "ps pgrep" },
	),
	tool(
		"process_info",
		"One program: its command, folder, memory and open ports",
		{ pid: num("Its number") },
		({ pid }) =>
			sh`p=/proc/${pid}; tr '\0' ' ' < $p/cmdline; echo; ls -l $p/cwd | sed 's/.*-> /folder: /'; grep -E '^(State|VmRSS|Threads)' $p/status; ss -ltnp 2>/dev/null | grep ${`pid=${pid},`} || true`,
	),
	tool(
		"process_stop",
		"Stop one program, first politely",
		{
			pid: num("Its number"),
			force: maybe(flag("At once, when it does not listen")),
		},
		({ pid, force }) =>
			sh`[ ${pid} -gt 1 ] || { echo "Not a program to stop: ${pid}"; exit 1; }; kill ${option("-9", force)} ${pid} || exit 1; sleep 1; if kill -0 ${pid} 2>/dev/null; then echo "still running"; else echo "stopped"; fi`,
		{ words: "kill" },
	),
	tool(
		"open_files",
		"Files that a program holds open",
		{ pid: num("Its number") },
		({ pid }) =>
			sh`ls -l ${`/proc/${pid}/fd`} | awk '{print $NF}' | sort | uniq -c`,
		{ words: "lsof" },
	),
	tool(
		"programs_installed",
		"Which of the usual tools for developers are here",
		{},
		() =>
			sh`for p in git node npm python3 pip3 go cargo java php ruby gcc make docker psql mysql sqlite3 redis-cli mongosh nginx jq curl ffmpeg magick gh; do printf '%-10s %s\n' "$p" "$(command -v "$p" || echo -)"; done`,
		{ ...READ, words: "which version tools" },
	),
	tool(
		"env_names",
		"Names of the environment variables that are set",
		{},
		() => sh`env | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p' | sort`,
		READ,
	),
	tool(
		"date_time",
		"Date, time and time zone of the machine",
		{},
		() => sh`date`,
		READ,
	),
	tool(
		"limits",
		"How many files and processes a program may have",
		{},
		() => sh`ulimit -a`,
		{ ...READ, words: "ulimit" },
	),
	tool(
		"who_is_here",
		"Who is logged in, and the last logins",
		{},
		() => sh`who; last -n 15 2>/dev/null`,
		VM,
	),
	tool(
		"failed_logins",
		"Addresses that tried to log in over SSH and failed",
		{},
		() =>
			sh`sudo -n journalctl -u ssh -u sshd --since "2 days ago" --no-pager | grep -iE 'failed|invalid' | grep -oE '[0-9]+(\.[0-9]+){3}' | sort | uniq -c | sort -rn | head -n 30`,
		{ ...VM, words: "security attack" },
	),
	tool(
		"system_log",
		"Newest lines of the system log",
		{ lines: num("How many", 80), only_errors: maybe(flag("Only errors")) },
		({ lines, only_errors }) =>
			sh`sudo -n journalctl --no-pager -n ${lines} ${option("-p", only_errors && "err")}`,
		{ ...VM, words: "journalctl syslog errors" },
	),
	tool(
		"kernel_log",
		"Newest messages of the kernel, such as out of memory",
		{},
		() => sh`sudo -n dmesg -T | tail -n 80`,
		{ ...VM, words: "dmesg oom" },
	),
	tool(
		"swap_make",
		"Use a file on the disk as more memory",
		{ gigabytes: num("Size", 2) },
		({ gigabytes }) =>
			sh`[ ! -e /swapfile ] || { echo "/swapfile is there already"; exit 1; }; sudo -n fallocate -l ${`${gigabytes}G`} /swapfile && sudo -n chmod 600 /swapfile && sudo -n mkswap /swapfile && sudo -n swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo -n tee -a /etc/fstab && free -m`,
		{ ...VM, words: "memory ram" },
	),
	tool(
		"time_zone_set",
		"Change the time zone",
		{ zone: name("Like Asia/Karachi") },
		({ zone }) => sh`sudo -n timedatectl set-timezone ${zone} && date`,
		VM,
	),
	tool(
		"host_name_set",
		"Give the machine another name",
		{ host: name("New name") },
		({ host }) => sh`sudo -n hostnamectl set-hostname ${host} && hostname`,
		VM,
	),
	tool(
		"restart_machine",
		"Restart the whole VM. Everything on it stops for a minute",
		{},
		() =>
			sh`sudo -n systemd-run --on-active=3 systemctl reboot && echo "It restarts in 3 seconds"`,
		{ ...VM, words: "reboot" },
	),
];
