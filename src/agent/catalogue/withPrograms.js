/** Packages that hold a program, where they are not called like it. */
const PACKAGES = {
	alpine: {
		node: "nodejs",
		npm: "nodejs npm",
		npx: "nodejs npm",
		python3: "python3 py3-pip",
		sqlite3: "sqlite",
		psql: "postgresql-client",
		pg_dump: "postgresql-client",
		mysql: "mariadb-client",
		mysqldump: "mariadb-client",
		"redis-cli": "redis",
		"magick|convert":
			"imagemagick imagemagick-jpeg imagemagick-webp font-dejavu",
		ffprobe: "ffmpeg",
		qrencode: "libqrencode-tools",
		pdftotext: "poppler-utils",
		pdfinfo: "poppler-utils",
		pdftoppm: "poppler-utils",
		pandoc: "pandoc-cli",
		"7z": "7zip",
		gh: "github-cli",
		"ssh-keygen": "openssh-keygen",
		"ssh-keyscan": "openssh-client-default",
		java: "openjdk17",
		javac: "openjdk17",
		mvn: "maven",
		cc: "build-base",
		"c++": "build-base",
		bundle: "ruby-bundler",
		nc: "netcat-openbsd",
		ping: "iputils",
		iconv: "musl-utils",
		keytool: "openjdk17",
		dotnet: "dotnet9-sdk",
	},
	debian: {
		node: "nodejs",
		npm: "nodejs npm",
		npx: "nodejs npm",
		python3: "python3 python3-pip python3-venv",
		psql: "postgresql-client",
		pg_dump: "postgresql-client",
		mysql: "mariadb-client",
		mysqldump: "mariadb-client",
		"redis-cli": "redis-tools",
		"magick|convert": "imagemagick",
		ffprobe: "ffmpeg",
		pdftotext: "poppler-utils",
		pdfinfo: "poppler-utils",
		pdftoppm: "poppler-utils",
		"7z": "p7zip-full",
		"ssh-keygen": "openssh-client",
		"ssh-keyscan": "openssh-client",
		java: "default-jdk-headless",
		javac: "default-jdk-headless",
		mvn: "maven",
		go: "golang-go",
		php: "php-cli",
		dotnet: "dotnet-sdk-8.0",
		cc: "build-essential",
		"c++": "build-essential",
		bundle: "ruby-bundler",
		nc: "netcat-openbsd",
		ping: "iputils-ping",
		iconv: "libc-bin",
		certbot: "certbot python3-certbot-nginx",
		docker: "docker.io docker-compose-v2",
		file: "file",
	},
};
/** Programs that come another way than from the system's packages. */
const OTHER = {
	yarn: "npm install -g yarn",
	pnpm: "npm install -g pnpm",
	mongosh: "see https://www.mongodb.com/docs/mongodb-shell/install/",
	sdkmanager: "install the Android command line tools",
};

/** BusyBox's own grep, find, cp and others know too few options: once, the phone gets the ones every Linux server has. */
const FULL_PROGRAMS =
	'[ "$(readlink "$(command -v grep)")" != /bin/busybox ] || timeout 60 apk add -q coreutils findutils grep tar >/dev/null 2>&1';

/**
 * A command that first says what to install when its program is missing, and
 * never waits for a person.
 * @param {string} command
 * @param {{needs?: string, before?: string, vm: boolean}} options
 */
export default function withPrograms(command, { needs, before, vm }) {
	const lines = [
		"export PAGER=cat GIT_PAGER=cat GIT_TERMINAL_PROMPT=0 DEBIAN_FRONTEND=noninteractive",
	];
	if (vm) {
		// A small server whose only user is root often has no sudo.
		lines.push(
			'command -v sudo >/dev/null || sudo() { [ "$1" != -n ] || shift; [ "$1" != -u ] || { u=$2; shift 2; set -- runuser -u "$u" -- "$@"; }; env "$@"; }',
		);
	} else lines.push(FULL_PROGRAMS);
	if (needs) {
		const programs = needs.split("|");
		const has = programs
			.map((it) => `command -v ${it} >/dev/null 2>&1`)
			.join(" || ");
		lines.push(
			`{ PATH="$PATH:/usr/sbin:/sbin"; ${has}; } || { echo '${programs[0]} is not installed. ${howToGet(needs, vm)}'; exit 127; }`,
		);
	}
	if (before) lines.push(before);
	return [...lines, command].join("\n");
}

function howToGet(needs, vm) {
	if (OTHER[needs]) return `To get it: ${OTHER[needs]}`;
	const program = needs.split("|")[0];
	const names = PACKAGES[vm ? "debian" : "alpine"];
	const packages = names[needs] || names[program] || program;
	return vm
		? `On Debian and Ubuntu, apt_install gets it: ${packages}`
		: `apk_install gets it: ${packages}`;
}
