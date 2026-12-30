import {
	flag,
	maybe,
	name,
	names,
	num,
	option,
	path,
	raw,
	sh,
	text,
	tool,
} from "./kit";

const VM = { on: "vm" };
/** nginx takes the new files a moment after the command ended. */
const RELOAD = raw("sudo -n systemctl reload nginx && sleep 1");
const NGINX = { ...VM, needs: "nginx", words: "web server" };
const SITE = name("Name of the site, like shop");

export default [
	tool(
		"nginx_site",
		"Serve a website, or send its domain to a program on a port",
		{
			site: SITE,
			domain: name("Domain, or _ for every address", "_"),
			folder: maybe(path("Full path of a folder with a built website")),
			port: maybe(
				num("Port of the backend. With a folder too, only /api goes there"),
			),
		},
		({ site, domain, folder, port }) => {
			if (!folder && !port) throw new Error("Give folder, port or both");
			if (!/^[\w*.-]+$/.test(domain) || !/^[\w.-]+$/.test(site))
				throw new Error(
					"site and domain may only have letters, digits, dots and -",
				);
			if (folder && /["\n\\$]/.test(folder))
				throw new Error("The folder's name has a character nginx cannot take");
			const proxy = `proxy_pass http://127.0.0.1:${port};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";`;
			const config = `server {
    listen 80${domain === "_" ? " default_server" : ""};
    server_name ${domain};
    client_max_body_size 25m;
${
	folder
		? `    root "${folder}";
    index index.html;
    location / {
        try_files $uri $uri/ /index.html;
    }
`
		: ""
}${
	port
		? `    location ${folder ? "/api" : "/"} {
        ${proxy}
    }
`
		: ""
}}
`;
			return sh`printf %s ${config} | sudo -n tee ${`/etc/nginx/sites-available/${site}`} && sudo -n ln -sf ${`/etc/nginx/sites-available/${site}`} ${`/etc/nginx/sites-enabled/${site}`} && ${domain === "_" ? raw("sudo -n rm -f /etc/nginx/sites-enabled/default && ") : ""}sudo -n nginx -t && ${RELOAD}${folder ? sh`; sudo -n -u www-data test -r ${`${folder}/index.html`} || echo ${`nginx may not read ${folder}: its user www-data needs x on every folder above it`}` : ""}`;
		},
		{ ...NGINX, words: "web server proxy domain deploy" },
	),
	tool(
		"nginx_check",
		"Whether nginx's settings are right",
		{},
		() => sh`sudo -n nginx -t`,
		NGINX,
	),
	tool(
		"nginx_reload",
		"Use nginx's new settings without a break",
		{},
		() => sh`sudo -n nginx -t && ${RELOAD}`,
		NGINX,
	),
	tool(
		"nginx_sites",
		"Sites nginx serves",
		{},
		() =>
			sh`ls /etc/nginx/sites-enabled && { grep -RHE '^\s*(listen|server_name|root|proxy_pass)' /etc/nginx/sites-enabled/ | sed 's|.*sites-enabled/||' || true; }`,
		NGINX,
	),
	tool(
		"nginx_remove_site",
		"Stop serving a site. Its files stay",
		{ site: SITE },
		({ site }) =>
			sh`sudo -n rm -- ${`/etc/nginx/sites-enabled/${site}`} && sudo -n nginx -t && ${RELOAD}`,
		NGINX,
	),
	tool(
		"nginx_errors",
		"Newest errors of nginx",
		{ lines: num("How many", 50) },
		({ lines }) => sh`sudo -n tail -n ${lines} /var/log/nginx/error.log`,
		NGINX,
	),
	tool(
		"nginx_visits",
		"Newest requests, and which statuses they got",
		{ lines: num("How many", 30) },
		({ lines }) =>
			sh`sudo -n awk '{c[$9]++} END {for (s in c) print s, c[s]}' /var/log/nginx/access.log; sudo -n tail -n ${lines} /var/log/nginx/access.log`,
		{ ...NGINX, words: "access log traffic" },
	),
	tool(
		"https_certificate",
		"Get a free HTTPS certificate for a domain that already leads to this VM",
		{
			domains: names("The domains"),
			email: name("Address for warnings about the certificate"),
		},
		({ domains, email }) =>
			sh`sudo -n certbot --nginx --non-interactive --agree-tos --redirect -m ${email} ${raw(
				[domains]
					.flat()
					.map((it) => option("-d", it).text)
					.join(" "),
			)}`,
		{ ...VM, needs: "certbot", timeout: 300, words: "ssl tls letsencrypt" },
	),
	tool(
		"https_renew_check",
		"Whether certificates will renew themselves",
		{},
		() => sh`sudo -n certbot certificates && sudo -n certbot renew --dry-run`,
		{ ...VM, needs: "certbot", timeout: 300, words: "ssl tls" },
	),
	tool(
		"ssh_key_make",
		"Make an SSH key without a passphrase, for deploys or GitHub",
		{
			file: path("New file", "~/.ssh/id_ed25519"),
			comment: text("What it is for", "kite"),
		},
		({ file, comment }) =>
			sh`f=${file.replace(/^\.\/~/, "~")}; case $f in "~/"*) f=$HOME/${raw("${f#??}")};; esac; mkdir -p "$(dirname "$f")" && ssh-keygen -q -t ed25519 -N '' -C ${comment} -f "$f" < /dev/null && cat "$f.pub"`,
		{ needs: "ssh-keygen", words: "security" },
	),
	tool(
		"ssh_host_keys",
		"Fingerprints of a server's SSH keys, to compare before trusting it",
		{ host: name("Name or address"), port: num("Port", 22) },
		({ host, port }) =>
			sh`ssh-keyscan -T 8 -p ${port} ${host} 2>/dev/null | ssh-keygen -lf -`,
		{ needs: "ssh-keyscan", words: "known hosts" },
	),
	tool(
		"self_signed_certificate",
		"A certificate for HTTPS tests on your own machine",
		{ host: name("Name or address", "localhost"), days: num("How long", 365) },
		({ host, days }) =>
			sh`openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days ${days} -subj ${`/CN=${host}`} -addext ${`subjectAltName=${/^[\d.]+$/.test(host) ? "IP" : "DNS"}:${host}`} 2>/dev/null && chmod 600 key.pem && ls -l key.pem cert.pem`,
		{ needs: "openssl", words: "ssl tls" },
	),
	tool(
		"secret_make",
		"Put a new random secret into a .env file. It is not shown",
		{ key: name("Its name, like JWT_SECRET"), file: path("The file", ".env") },
		({ key, file }) => {
			if (!/^[A-Za-z_]\w*$/.test(key))
				throw new Error("key may only have letters, digits and _");
			return sh`if grep -q ${`^${key}=`} ${file} 2>/dev/null; then echo ${`${key} is there already`}; exit 1; fi; umask 077; [ -z "$(tail -c 1 ${file} 2>/dev/null)" ] || echo >> ${file}; printf '%s=%s\n' ${key} "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')" >> ${file} && echo ${`${key} is in ${file}`}`;
		},
		{ words: "password random key token" },
	),
	tool(
		"env_file_names",
		"Names in a .env file, without their values",
		{ file: path("The file", ".env") },
		({ file }) =>
			sh`sed -nE 's/^(export +)?([A-Za-z_][A-Za-z0-9_]*)=(.*)/\2 \3/p' ${file} | awk '{print $1 (NF > 1 ? "" : "  (empty)")}'`,
		{ words: "configuration dotenv" },
	),
	tool(
		"secrets_scan",
		"Keys and passwords that are written in the code. Shows where, not what",
		{ path: path("Folder", ".") },
		({ path }) =>
			sh`grep -rniIEo --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.venv --exclude-dir=dist --exclude='package-lock.json' -e ${String.raw`AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|sk-[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|(password|passwd|secret|api_?key|token)["']?\s*[:=]\s*["'][^"' ]{8,}["']`} -- ${path} | awk -F: '{text=$0; sub(/^[^:]*:[^:]*:/, "", text); print $1 ":" $2 ": " substr(text, 1, 8) "…"}' | head -n 200`,
		{ reads: true, words: "security leak credentials" },
	),
	tool(
		"security_updates",
		"Whether the VM has updates to install and needs a restart",
		{},
		() =>
			sh`apt list --upgradable 2>/dev/null | grep -i security | head -n 50; [ -f /var/run/reboot-required ] && echo "It needs a restart" || echo "No restart needed"`,
		{ ...VM, reads: true, words: "patch" },
	),
	tool(
		"ssh_settings",
		"How people may log in to this VM",
		{},
		() =>
			sh`sudo -n sshd -T | grep -E '^(port|permitrootlogin|passwordauthentication|pubkeyauthentication|maxauthtries|allowusers)'`,
		{ ...VM, words: "sshd security password" },
	),
	tool(
		"deploy_static",
		"Copy a built website to the place nginx reads",
		{
			from: path("Folder with the built site", "dist"),
			site: SITE,
			really_empty: maybe(flag("Remove files that are not in the new build")),
		},
		({ from, site, really_empty }) =>
			sh`test -f ${`${from}/index.html`} && sudo -n mkdir -p ${`/var/www/${site}`} && ${really_empty ? sh`sudo -n find ${`/var/www/${site}`} -mindepth 1 -delete && ` : ""}sudo -n cp -r ${`${from}/.`} ${`/var/www/${site}/`} && sudo -n chmod -R a+rX ${`/var/www/${site}`} && ls ${`/var/www/${site}`}`,
		{ ...VM, words: "website publish" },
	),
];
