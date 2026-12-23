const JSON_SECTION = /"(?:dev|optional)?dependencies"\s*:\s*\{([^}]*)\}/gi;
const JSON_ENTRY = /"([^"\\]+)"\s*:\s*"([~^]|>=)?v?(\d[\w.+-]*)"/g;
const PYTHON_ENTRY =
	/^([ \t]*([a-z\d][\w.-]*)(?:\[[^\]]*\])?[ \t]*(?:==|>=|~=)[ \t]*)(\d[\w.!+-]*)/gim;
const AT_ONCE = 6;

/** The files this reads, and where their packages come from. */
export const LISTS = {
	"package.json": {
		read: readPackageJson,
		ask: askNpm,
		install: "npm install",
	},
	"requirements.txt": {
		read: readRequirements,
		ask: askPyPi,
		install: "pip install -r requirements.txt",
	},
};

/**
 * @typedef {{name: string, version: string, from: number}} Entry
 * `from` is where the version starts in the file.
 */

/** @returns {Entry[]} only packages with a version that has a number */
function readPackageJson(text) {
	JSON.parse(text);
	return [...text.matchAll(JSON_SECTION)].flatMap((section) => {
		const start = section.index + section[0].length - section[1].length - 1;
		return [...section[1].matchAll(JSON_ENTRY)].map((entry) => ({
			name: entry[1],
			version: entry[3],
			from: start + entry.index + entry[0].length - entry[3].length - 1,
		}));
	});
}

/** @returns {Entry[]} */
function readRequirements(text) {
	return [...text.matchAll(PYTHON_ENTRY)].map((entry) => ({
		name: entry[2],
		version: entry[3],
		from: entry.index + entry[1].length,
	}));
}

/**
 * Asks for the newest version of every package, a few at a time.
 * @param {Entry[]} entries
 * @param {(name: string) => Promise<{version: string, warning?: string}>} ask
 * @param {(entry: Entry, result: {newest?: string, warning?: string, error?: string, step?: string}) => void} onResult
 */
export async function findUpdates(entries, ask, onResult) {
	const waiting = [...entries];
	await Promise.all(Array.from({ length: AT_ONCE }, work));

	async function work() {
		while (waiting.length) {
			const entry = waiting.shift();
			try {
				const { version, warning } = await ask(entry.name);
				const step = stepTo(entry.version, version);
				onResult(entry, { newest: version, warning, step });
			} catch (error) {
				onResult(entry, { error: error.message });
			}
		}
	}
}

/** @returns {"major"|"minor"|""} how big the step is; "" when there is none */
export function stepTo(current, newest) {
	const [from, to] = [current, newest].map(numbers);
	const index = to.findIndex((number, at) => number !== (from[at] || 0));
	if (index < 0) return isPreview(current) && !isPreview(newest) ? "minor" : "";
	if (to[index] < (from[index] || 0)) return "";
	// Below 1.0 every second number may break something.
	const breaking = index === 0 || (index === 1 && to[0] === 0);
	return breaking ? "major" : "minor";
}

function numbers(version) {
	return version
		.split(/[-+]|(?<=\d)(?=[a-z])/i)[0]
		.split(".")
		.map((part) => Number.parseInt(part, 10) || 0);
}

function isPreview(version) {
	return /-|\d(a|b|rc|\.dev)\d/i.test(version);
}

async function askNpm(name) {
	const path = name.replace("/", "%2F");
	const { version, deprecated } = await getJson(
		`https://registry.npmjs.org/${path}/latest`,
	);
	return { version, warning: deprecated && `Deprecated: ${deprecated}` };
}

async function askPyPi(name) {
	const { info } = await getJson(`https://pypi.org/pypi/${name}/json`);
	return {
		version: info.version,
		warning: info.yanked ? "This version was withdrawn" : "",
	};
}

async function getJson(url) {
	const response = await fetch(url);
	if (response.status === 404) throw new Error("Not in the public registry");
	if (!response.ok) throw new Error(`The registry answered ${response.status}`);
	return response.json();
}
