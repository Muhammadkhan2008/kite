import { name, names, raw, sh, text, tool } from "./kit";

const VM = { on: "vm", timeout: 600, needs: "apt-get" };
const PHONE = { on: "phone", timeout: 600 };
const PACKAGES = names("Packages");
/** Waits for another installer, and asks nothing. */
const APT = raw(
	"sudo -n DEBIAN_FRONTEND=noninteractive apt-get -y -o DPkg::Lock::Timeout=180",
);

export default [
	tool(
		"apt_refresh",
		"Get the newest list of packages",
		{},
		() => sh`${APT} update`,
		{ ...VM, words: "update" },
	),
	tool(
		"apt_install",
		"Install programs on the VM",
		{ packages: PACKAGES },
		({ packages }) =>
			sh`${APT} install ${packages} || { ${APT} update && ${APT} install ${packages}; }`,
		{ ...VM, words: "package" },
	),
	tool(
		"apt_remove",
		"Remove programs from the VM",
		{ packages: PACKAGES },
		({ packages }) => sh`${APT} remove ${packages}`,
		{ ...VM, words: "uninstall package" },
	),
	tool(
		"apt_search",
		"Find a package",
		{ query: text("Words") },
		({ query }) => sh`apt-cache search -- ${query} | head -n 60`,
		{ ...VM, reads: true, words: "package" },
	),
	tool(
		"apt_show",
		"Version and description of a package",
		{ package: name("The package") },
		(args) => sh`apt-cache show ${args.package} | head -n 40 | grep .`,
		{ ...VM, reads: true, words: "info package" },
	),
	tool(
		"apt_installed",
		"Installed packages",
		{ like: text("Only names like", "*") },
		({ like }) =>
			sh`dpkg-query -W -f=${"${Package} ${Version}\\n"} ${like} | head -n 400`,
		{ ...VM, reads: true, words: "list package dpkg" },
	),
	tool(
		"apt_outdated",
		"Packages with a newer version",
		{},
		() => sh`apt list --upgradable 2>/dev/null`,
		{ ...VM, reads: true, words: "upgradable package" },
	),
	tool(
		"apt_upgrade",
		"Bring every package of the VM up to date",
		{},
		() => sh`${APT} update && ${APT} upgrade`,
		{ ...VM, words: "update security" },
	),
	tool(
		"apt_clean",
		"Remove what no package needs any more, to free disk",
		{},
		() => sh`${APT} autoremove && ${APT} clean && df -hP /`,
		{ ...VM, words: "space" },
	),
	tool(
		"node_install",
		"Install Node.js on the VM from nodejs.org, for the whole machine",
		{ version: name("Main version", "22") },
		({
			version,
		}) => sh`case $(uname -m) in x86_64) a=x64;; aarch64) a=arm64;; *) echo "No build for $(uname -m)"; exit 1;; esac
base=https://nodejs.org/dist/${`latest-v${version}.x`}
d=$(mktemp -d) && (cd "$d" && curl -fsSLO "$base/SHASUMS256.txt" && f=$(grep -o ${`node-v${version}[.0-9]*-linux-`}$a.tar.gz SHASUMS256.txt | head -n 1) && curl -fsSLO "$base/$f" && grep " $f\$" SHASUMS256.txt | sha256sum -c - && sudo -n tar xzf "$f" -C /usr/local --strip-components=1 --exclude='*.md' --exclude=LICENSE); code=$?; rm -rf "$d"; [ $code = 0 ] && node -v && npm -v`,
		{ on: "vm", timeout: 600, needs: "curl", words: "npm nodejs" },
	),
	tool(
		"docker_install",
		"Install Docker with Compose from the system's packages",
		{},
		() =>
			sh`${APT} update && ${APT} install docker.io && { ${APT} install docker-compose-v2 || ${APT} install docker-compose; } && sudo -n usermod -aG docker "$(id -un)" && sudo -n docker version`,
		{ ...VM, words: "container" },
	),
	tool(
		"apk_install",
		"Install programs in Kite's Alpine terminal",
		{ packages: PACKAGES },
		({ packages }) => sh`apk add -- ${packages}`,
		{ ...PHONE, words: "package" },
	),
	tool(
		"apk_remove",
		"Remove programs from Alpine",
		{ packages: PACKAGES },
		({ packages }) => sh`apk del -- ${packages}`,
		{ ...PHONE, words: "uninstall package" },
	),
	tool(
		"apk_search",
		"Find an Alpine package",
		{ query: text("Part of its name") },
		({ query }) =>
			sh`{ apk search -ev -- ${query}; apk search -v -- ${query}; } | awk ${"!seen[$0]++"} | head -n 60`,
		{ ...PHONE, words: "package" },
	),
	tool(
		"apk_installed",
		"Installed Alpine packages",
		{},
		() => sh`apk info -v | sort`,
		{ ...PHONE, reads: true, words: "list package" },
	),
	tool(
		"apk_upgrade",
		"Bring every Alpine package up to date",
		{},
		() => sh`apk upgrade --update-cache`,
		{ ...PHONE, words: "update" },
	),
];
