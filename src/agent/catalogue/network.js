import {
	flag,
	maybe,
	name,
	names,
	num,
	oneOf,
	option,
	path,
	raw,
	sh,
	start,
	text,
	tool,
} from "./kit";

const URL = name("Address with http:// or https://");
const CURL = { needs: "curl" };
const VM = { on: "vm" };
const HEADERS = maybe({
	...names("x"),
	kind: "lines",
	description: "Lines like Authorization: Bearer …",
});
const headers = (lines = []) =>
	raw(
		[lines]
			.flat()
			.map((line) => option("-H", line).text)
			.join(" "),
	);

export default [
	tool(
		"ports_open",
		"Ports that programs of this machine listen on",
		{},
		() => sh`ss -ltn 2>/dev/null || netstat -ltn`,
		{ reads: true, words: "listening busy port" },
	),
	tool(
		"port_owner",
		"Which program uses a port",
		{ port: num("Port") },
		({ port }) =>
			sh`sudo -n ss -ltnp ${`sport = :${port}`} 2>/dev/null || ss -ltnp ${`sport = :${port}`} || netstat -ltnp | grep ${`:${port} `}`,
		{ words: "busy address already in use" },
	),
	tool(
		"port_wait",
		"Wait until a server on this machine answers on its port",
		{ port: num("Port"), seconds: num("How long at most", 30) },
		({ port, seconds }) =>
			sh`i=0; while [ $i -lt ${seconds} ]; do if nc -z -w 1 127.0.0.1 ${port} 2>/dev/null; then echo "Port "${port}" answers after $i s"; exit 0; fi; i=$((i+1)); sleep 1; done; echo "Nothing answers"; exit 1`,
		{ needs: "nc", words: "ready started" },
	),
	tool(
		"port_check",
		"Whether a port of another machine can be reached",
		{ host: name("Name or address"), port: num("Port") },
		({ host, port }) => sh`nc -z -v -w 6 ${host} ${port}`,
		{ needs: "nc", words: "firewall telnet" },
	),
	tool(
		"ping_host",
		"Whether a machine answers, and how fast",
		{ host: name("Name or address") },
		({ host }) => sh`ping -c 4 -w 10 ${host}`,
		{ needs: "ping" },
	),
	tool(
		"dns_lookup",
		"What a domain name leads to",
		{
			host: name("Domain"),
			type: oneOf(
				["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SOA"],
				"Kind of record",
				"A",
			),
		},
		({ host, type }) =>
			sh`if command -v dig >/dev/null; then dig +noall +answer ${host} ${type}; else nslookup ${`-type=${type}`} ${host}; fi`,
		{ words: "domain record nslookup dig" },
	),
	tool(
		"public_address",
		"The address the internet sees this machine at",
		{},
		() => sh`curl -fsS -m 10 https://checkip.amazonaws.com`,
		{ ...CURL, words: "ip" },
	),
	tool(
		"own_addresses",
		"The machine's own network addresses",
		{},
		() => sh`ip -brief address 2>/dev/null || ifconfig`,
		{ reads: true, words: "ip interface" },
	),
	tool(
		"route_to",
		"The way to another machine, to see where it stops",
		{ host: name("Name or address") },
		({ host }) => sh`traceroute -w 2 -m 20 ${host}`,
		{ needs: "traceroute" },
	),
	tool(
		"http_headers",
		"Status and headers of a web address",
		{ url: URL },
		({ url }) => sh`curl -sSIL -m 30 ${url}`,
		{ ...CURL, words: "head response" },
	),
	tool(
		"http_request",
		"Send a request to an API and show status, headers and answer",
		{
			url: URL,
			method: oneOf(
				["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
				"Method",
				"GET",
			),
			body: maybe(text("What to send, such as JSON")),
			headers: HEADERS,
		},
		(args) =>
			start(
				sh`curl -sS -i -m 60 ${args.method === "HEAD" ? raw("-I") : option("-X", args.method)} ${headers(args.headers)} ${args.body && !/content-type/i.test(String(args.headers)) ? option("-H", "Content-Type: application/json") : ""} ${option("--data-binary", args.body?.replace(/^@/, " @"))} ${args.url}`,
				"-c 20000",
			),
		{ ...CURL, words: "curl rest post json fetch" },
	),
	tool(
		"http_upload",
		"Send a file to an API as a form",
		{
			url: URL,
			field: name("Name of the form field", "file"),
			file: path("The file"),
			headers: HEADERS,
		},
		(args) =>
			start(
				sh`curl -sS -i -m 120 ${headers(args.headers)} -F ${`${args.field}=@${args.file}`} ${args.url}`,
				"-c 20000",
			),
		{ ...CURL, words: "curl multipart" },
	),
	tool(
		"http_time",
		"How long each part of a request takes",
		{ url: URL },
		({ url }) =>
			sh`curl -sS -o /dev/null -m 60 -w ${"status %{http_code}\\nname found %{time_namelookup}s\\nconnected %{time_connect}s\\nencrypted %{time_appconnect}s\\nfirst byte %{time_starttransfer}s\\nall %{time_total}s, %{size_download} bytes\\n"} ${url}`,
		{ ...CURL, words: "speed slow performance" },
	),
	tool(
		"http_status_many",
		"Status of several web addresses",
		{ urls: names("The addresses") },
		({ urls }) =>
			sh`for u in ${urls}; do printf '%s  %s\n' "$(curl -s -o /dev/null -m 15 -L -w '%{http_code}' "$u")" "$u"; done`,
		{ ...CURL, words: "health check links" },
	),
	tool(
		"http_load",
		"Send many requests to your own server and measure it",
		{
			url: URL,
			requests: num("How many", 200),
			at_once: num("At the same time", 10),
		},
		({ url, requests, at_once }) =>
			sh`seq ${Math.min(requests, 5000)} | URL=${url} xargs -P ${Math.min(at_once, 50)} -I{} sh -c 'curl -s -o /dev/null -m 30 -w "%{http_code} %{time_total}\n" "$URL"' | awk '{codes[$1]++; t[NR]=$2; s+=$2; if ($2>m) m=$2} END {for (c in codes) print "status " c ": " codes[c]; printf "average %.3fs, slowest %.3fs\n", s/NR, m}'`,
		{ ...CURL, words: "benchmark stress performance" },
	),
	tool(
		"download_file",
		"Download a file into the project",
		{ url: URL, to: path("New file") },
		({ url, to }) =>
			sh`curl -fL --retry 2 -m 550 -sS -o ${to} ${url} && ls -l ${to}`,
		{ ...CURL, timeout: 600, words: "wget fetch" },
	),
	tool(
		"certificate_info",
		"Who issued a site's certificate and when it ends",
		{ host: name("Domain"), port: num("Port", 443) },
		({ host, port }) =>
			sh`openssl s_client -connect ${`${host}:${port}`} -servername ${host} < /dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates -ext subjectAltName`,
		{ needs: "openssl", words: "tls ssl https expiry" },
	),
	tool(
		"whois_lookup",
		"Who registered a domain and when it ends",
		{ host: name("Domain") },
		({ host }) =>
			sh`whois ${host} | grep -iE '^ *(domain|registrar|creat|expir|updated|name server|status)' | head -n 40`,
		{ needs: "whois" },
	),
	tool(
		"firewall_status",
		"Rules of the VM's own firewall. The provider has another one",
		{},
		() => sh`sudo -n ufw status verbose`,
		{ ...VM, needs: "ufw", words: "ufw" },
	),
	tool(
		"firewall_allow",
		"Let a port through the VM's own firewall",
		{ port: num("Port"), protocol: oneOf(["tcp", "udp"], "Protocol", "tcp") },
		({ port, protocol }) =>
			sh`sudo -n ufw allow ${`${port}/${protocol}`} && sudo -n ufw status`,
		{ ...VM, needs: "ufw", words: "ufw open" },
	),
	tool(
		"firewall_close",
		"Take away a rule that lets a port through",
		{ port: num("Port"), protocol: oneOf(["tcp", "udp"], "Protocol", "tcp") },
		({ port, protocol }) =>
			sh`sudo -n ufw delete allow ${`${port}/${protocol}`} && sudo -n ufw status`,
		{ ...VM, needs: "ufw", words: "ufw deny" },
	),
	tool(
		"connections_open",
		"Machines this one is connected to now",
		{},
		() => sh`ss -tn state established 2>/dev/null | head -n 100`,
		VM,
	),
	tool(
		"network_use",
		"Bytes in and out of each network card",
		{},
		() =>
			sh`awk 'NR > 2 {sub(/:/, " "); printf "%-10s in %.1f MB  out %.1f MB\n", $1, $2/1e6, $10/1e6}' /proc/net/dev`,
		{ reads: true, words: "traffic bandwidth" },
	),
];
