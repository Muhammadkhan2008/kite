/** What GitHub offers. A Mac minute costs a private repository the most. */
const MACHINES = {
	linux: { name: "Linux", runner: "ubuntu-latest" },
	windows: { name: "Windows", runner: "windows-latest" },
	mac: { name: "Mac", runner: "macos-latest" },
	android: { name: "Android", runner: "ubuntu-latest", steps: emulator },
};
const SCRIPT = ".github/kite-cloud.sh";
const START = "@@KITE start";
const END = "@@KITE exit";

export default MACHINES;

/**
 * The files that make GitHub run a command on the machines. The command is a
 * file of its own: GitHub would read ${{ }} in a workflow as its own language.
 * @param {{machines: string[], command: string, minutes: number, folder: string}} job
 * @returns {Record<string, string>} path in the repository → content
 */
export function filesFor({ machines, command, minutes, folder }) {
	return {
		".github/workflows/kite-cloud.yml": [
			"name: Kite cloud run",
			"on:",
			"  push:",
			'    branches: ["kite-cloud/**"]',
			"permissions:",
			"  contents: read",
			"jobs:",
			...machines.flatMap((id) => jobOf(id, minutes)),
			"",
		].join("\n"),
		[SCRIPT]: [
			`cd "$GITHUB_WORKSPACE" && cd ${quote(folder || ".")} || exit 97`,
			`echo "${START}"`,
			"(",
			command,
			")",
			"code=$?",
			"echo",
			`echo "${END} $code"`,
			"exit $code",
			"",
		].join("\n"),
	};
}

/**
 * What the command wrote and its exit code, from the log of a whole job.
 * @param {string} log
 * @returns {{text: string, code: number|null}} code: null when it did not end
 */
export function outputOf(log) {
	const lines = log
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, ""));
	const start = lines.findIndex((line) => line.trim() === START);
	if (start < 0) return { text: lines.join("\n").trim(), code: null };
	const rest = lines.slice(start + 1);
	const end = rest.findLastIndex((line) => line.startsWith(`${END} `));
	return {
		text: rest
			.slice(0, end < 0 ? undefined : end)
			.join("\n")
			.trim(),
		code: end < 0 ? null : Number(rest[end].slice(END.length)),
	};
}

function jobOf(id, minutes) {
	const { name, runner, steps = plainStep } = MACHINES[id];
	return [
		`  ${id}:`,
		`    name: ${name}`,
		`    runs-on: ${runner}`,
		`    timeout-minutes: ${minutes}`,
		"    steps:",
		"      - uses: actions/checkout@v7",
		"        with:",
		"          persist-credentials: false",
		...steps(),
	];
}

function plainStep() {
	return [`      - run: bash ${SCRIPT}`, "        shell: bash"];
}

/** The emulator is only quick when it may use the machine's own processor. */
function emulator() {
	return [
		"      - run: |",
		`          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules`,
		"          sudo udevadm control --reload-rules",
		"          sudo udevadm trigger --name-match=kvm",
		"      - uses: reactivecircus/android-emulator-runner@v2",
		"        with:",
		"          api-level: 34",
		"          target: google_apis",
		"          arch: x86_64",
		"          profile: pixel_5",
		"          disable-animations: true",
		`          script: bash ${SCRIPT}`,
	];
}

function quote(value) {
	return `'${value.replaceAll("'", `'\\''`)}'`;
}
