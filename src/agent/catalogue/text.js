import { GREP_STEPS_OVER } from "../secrets";
import {
	flag,
	maybe,
	name,
	num,
	oneOf,
	option,
	path,
	paths,
	raw,
	sh,
	text,
	tool,
} from "./kit";

const READ = { reads: true };
const HERE = path("Folder or file", ".");
/** Secret files and folders that hold no work of the user stay out. */
const GREP = raw(
	`grep -rnIE --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.venv --exclude-dir=dist --exclude-dir=build --exclude='*.min.*' --exclude='package-lock.json' ${GREP_STEPS_OVER}`,
);
const MOST = raw("| cut -c 1-300 | head -n 300");
const JQ = { ...READ, needs: "jq" };
const PY = { ...READ, needs: "python3" };

export default [
	tool(
		"search_pattern",
		"Lines that match a regular expression, with the lines around them",
		{
			pattern: text("Extended regular expression"),
			path: HERE,
			files: maybe(text("Only files like *.js")),
			around: num("Lines before and after", 0),
			any_case: maybe(flag("Ignore upper and lower case")),
		},
		({ pattern, path, files, around, any_case }) =>
			sh`${GREP} ${option("-i", any_case)} -C ${around} ${option("--include=", files)} -e ${pattern} -- ${path} ${MOST}`,
		{ ...READ, words: "grep regex rg" },
	),
	tool(
		"count_matches",
		"How often a pattern is in each file",
		{ pattern: text("Extended regular expression"), path: HERE },
		({ pattern, path }) =>
			sh`${GREP} -c -e ${pattern} -- ${path} | grep -v ':0$' | sort -t: -k2 -rn | head -n 100`,
		{ ...READ, words: "grep" },
	),
	tool(
		"files_without",
		"Files that do not contain a text, such as a licence header",
		{
			pattern: text("Extended regular expression"),
			path: HERE,
			files: maybe(text("Only files like *.js")),
		},
		({ pattern, path, files }) =>
			sh`${GREP} -L ${option("--include=", files)} -e ${pattern} -- ${path} | head -n 300`,
		{ ...READ, words: "missing" },
	),
	tool(
		"list_todos",
		"TODO, FIXME and HACK notes in the code",
		{ path: HERE },
		({ path }) =>
			sh`${GREP} -e ${String.raw`\b(TODO|FIXME|HACK|XXX)\b`} -- ${path} ${MOST}`,
		READ,
	),
	tool(
		"list_functions",
		"Functions and classes of the code with their lines",
		{ path: HERE },
		({ path }) =>
			sh`${GREP} -e ${String.raw`^\s*(export\s+(default\s+)?)?(async\s+)?(function|class|def|func|fn|interface|struct|enum|trait)\s+\w+`} -- ${path} ${MOST}`,
		{ ...READ, words: "outline symbols definitions" },
	),
	tool(
		"find_uses",
		"Where a word, such as a function's name, is used",
		{ word: name("The word"), path: HERE },
		({ word, path }) => sh`${GREP} -w -e ${word} -- ${path} ${MOST}`,
		{ ...READ, words: "references usages callers" },
	),
	tool(
		"list_env_names",
		"Names of the environment variables the code reads",
		{ path: HERE },
		({ path }) =>
			sh`${GREP} -oh -e ${String.raw`(process\.env\.|import\.meta\.env\.|os\.environ\[?.?|getenv\(.?)[A-Z_][A-Z0-9_]+`} -- ${path} | sed -E ${"s/.*[^A-Z0-9_]([A-Z_][A-Z0-9_]+)$/\\1/"} | sort | uniq -c | sort -rn`,
		{ ...READ, words: "configuration settings" },
	),
	tool(
		"list_routes",
		"Addresses that the backend code answers (Express, Fastify, Flask, FastAPI)",
		{ path: HERE },
		({ path }) =>
			sh`${GREP} -e ${String.raw`\b(app|router|server|api|bp|blueprint)\.(get|post|put|patch|delete|route|all|use)\(\s*["'\`]`} -- ${path} ${MOST}`,
		{ ...READ, words: "endpoints api" },
	),
	tool(
		"list_links",
		"Web addresses in the files",
		{ path: HERE },
		({ path }) =>
			sh`${GREP} -oh -e ${String.raw`https?://[A-Za-z0-9._~:/?#@!$&*+,;=%-]+`} -- ${path} | sed ${"s/^[0-9]*://"} | sort | uniq -c | sort -rn | head -n 200`,
		{ ...READ, words: "urls" },
	),
	tool(
		"replace_text",
		"Replace an exact text in many files. Shows the files only, unless really is true",
		{
			find: text("The exact text"),
			put: text("New text", ""),
			path: HERE,
			files: maybe(text("Only files like *.js")),
			really: maybe(flag("Change them")),
		},
		({ find, put, path, files, really }) =>
			sh`FIND=${find} PUT=${put || raw("''")} REALLY=${really ? "1" : raw("''")} ONLY=${files || "*"} python3 -I -c ${REPLACE} ${path}`,
		{ needs: "python3", words: "sed rename refactor" },
	),
	tool(
		"sort_lines",
		"The lines of a file in order",
		{
			path: path("File"),
			unique: maybe(flag("Each line once")),
			numbers: maybe(flag("By number")),
			reverse: maybe(flag("The other way round")),
		},
		({ path, unique, numbers, reverse }) =>
			sh`sort ${option("-u", unique)} ${option("-n", numbers)} ${option("-r", reverse)} -- ${path} | head -n 1000`,
		READ,
	),
	tool(
		"count_same_lines",
		"Lines of a file by how often they are in it",
		{ path: path("File"), count: num("How many", 40) },
		({ path, count }) =>
			sh`sort -- ${path} | uniq -c | sort -rn | head -n ${count}`,
		{ ...READ, words: "frequency log errors" },
	),
	tool(
		"json_get",
		"A part of a JSON file, with a jq filter",
		{
			path: path("JSON file"),
			filter: text("Like .scripts or .items[].name", "."),
		},
		({ path, filter }) => {
			if (/^\s*-|\b(import|include)\b/.test(filter)) {
				throw new Error("filter must be a plain jq filter");
			}
			return sh`env -i PATH="$PATH" jq ${filter} ${path}`;
		},
		{ ...JQ, words: "query" },
	),
	tool(
		"json_check",
		"Whether files are valid JSON, and where the mistake is",
		{ paths: paths("JSON files") },
		({ paths }) =>
			sh`for f in ${paths}; do if jq empty "$f"; then echo "valid   $f"; else echo "INVALID $f"; fi; done`,
		{ ...JQ, words: "validate syntax" },
	),
	tool(
		"json_format",
		"Write a JSON file again with neat lines",
		{ path: path("JSON file") },
		({ path }) =>
			sh`out=$(mktemp) && jq . ${path} > "$out" && cat "$out" > ${path}; code=$?; rm -f "$out"; exit $code`,
		{ needs: "jq", words: "pretty" },
	),
	tool(
		"json_set",
		"Change one value in a JSON file",
		{
			path: path("JSON file"),
			key: text("Path of the value, like .scripts.build"),
			value: text("The new value as JSON, so text needs its quotes"),
		},
		({ path, key, value }) =>
			sh`out=$(mktemp) && jq --argjson kite ${value} ${`${key} = $kite`} ${path} > "$out" && cat "$out" > ${path}; code=$?; rm -f "$out"; exit $code`,
		{ needs: "jq" },
	),
	tool(
		"csv_look",
		"Columns, number of rows and the first rows of a CSV file",
		{ path: path("CSV file"), rows: num("How many", 5) },
		({ path, rows }) => sh`python3 -I -c ${CSV} ${path} ${rows}`,
		{ ...PY, words: "table spreadsheet" },
	),
	tool(
		"csv_to_json",
		"Turn a CSV file into a JSON file",
		{ path: path("CSV file"), to: path("New JSON file") },
		({ path, to }) =>
			sh`python3 -I -c ${`import csv, json, sys\nrows = list(csv.DictReader(open(sys.argv[1], newline="", encoding="utf-8-sig")))\njson.dump(rows, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=2)\nprint(len(rows), "rows")`} ${path} ${to}`,
		{ needs: "python3" },
	),
	tool(
		"xml_check",
		"Whether files are well-formed XML or SVG",
		{ paths: paths("Files") },
		({ paths }) =>
			sh`python3 -I -c ${`import sys\nfrom xml.parsers import expat\nfor f in sys.argv[1:]:\n    try:\n        expat.ParserCreate().ParseFile(open(f, "rb")); print("valid  ", f)\n    except expat.ExpatError as e: print("INVALID", f, e)`} ${paths}`,
		{ ...PY, words: "validate svg" },
	),
	tool(
		"base64_encode",
		"A text or a small file as Base64",
		{ value: maybe(text("Text")), path: maybe(path("Or a file")) },
		({ value, path }) =>
			path ? sh`base64 ${path}` : sh`printf %s ${value || raw("''")} | base64`,
		READ,
	),
	tool(
		"base64_decode",
		"The text behind Base64, or a file made from it",
		{ value: text("Base64"), to: maybe(path("Write it to this file")) },
		({ value, to }) =>
			to
				? sh`printf %s ${value} | base64 -d > ${to} && wc -c ${to}`
				: sh`printf %s ${value} | base64 -d`,
	),
	tool(
		"read_jwt",
		"What is inside a JSON web token. Its signature is not checked",
		{ token: name("The token") },
		({ token }) =>
			sh`python3 -I -c ${`import sys, base64\nfor part in sys.argv[1].split(".")[:2]:\n    print(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)).decode())`} ${token}`,
		PY,
	),
	tool(
		"url_encode",
		"A text made safe for a web address, or back",
		{ value: text("Text"), back: maybe(flag("Decode it")) },
		({ value, back }) =>
			sh`python3 -I -c ${`import sys, urllib.parse as u\nprint(u.${back ? "unquote" : "quote"}(sys.argv[1]${back ? "" : ", safe=''"}))`} ${value}`,
		PY,
	),
	tool(
		"convert_time",
		"A Unix time as a date, or now",
		{ seconds: maybe(num("Unix time in seconds; now when missing")) },
		({ seconds }) =>
			sh`date -u -d ${seconds == null ? "now" : `@${seconds}`} ${"+%Y-%m-%d %H:%M:%S UTC (%s)"}`,
		{ ...READ, words: "timestamp epoch" },
	),
	tool(
		"calculate",
		"Work out a sum exactly",
		{ sum: text("Like (12.5*3)/7 or 2**64") },
		({ sum }) => sh`python3 -I -c ${SUM} ${sum}`,
		{ ...PY, words: "math calculator" },
	),
];

const REPLACE = `import fnmatch, os, sys
find, put, really, only = (os.environ[k] for k in ("FIND", "PUT", "REALLY", "ONLY"))
skip = {"node_modules", ".git", ".venv", "dist", "build", "__pycache__"}
top = sys.argv[1]
def files():
    if os.path.isfile(top): yield top; return
    for folder, inner, names in os.walk(top):
        inner[:] = [d for d in inner if d not in skip]
        for n in names:
            if fnmatch.fnmatch(n, only): yield os.path.join(folder, n)
total = 0
for f in files():
    if os.path.islink(f) or os.path.getsize(f) > 5_000_000: continue
    try: old = open(f, encoding="utf-8", newline="").read()
    except (UnicodeDecodeError, OSError): continue
    n = old.count(find)
    if not n: continue
    total += n
    print(n, f)
    if really: open(f, "w", encoding="utf-8", newline="").write(old.replace(find, put))
print("Replaced" if really else "Found, nothing changed yet:", total)`;

const CSV = `import csv, sys
with open(sys.argv[1], newline="", encoding="utf-8-sig") as f:
    rows = csv.reader(f)
    head = next(rows, [])
    print("columns:", ", ".join(head))
    n = 0
    for row in rows:
        if n < int(sys.argv[2]): print(row)
        n += 1
print("rows:", n)`;

/** Numbers and operators only: nothing in the text is run as code. */
const SUM = `import ast, operator as o, sys
OPS = {ast.Add: o.add, ast.Sub: o.sub, ast.Mult: o.mul, ast.Div: o.truediv, ast.FloorDiv: o.floordiv, ast.Mod: o.mod, ast.USub: o.neg, ast.UAdd: o.pos}
def work(n):
    if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)): return n.value
    if isinstance(n, ast.UnaryOp): return OPS[type(n.op)](work(n.operand))
    if isinstance(n, ast.BinOp):
        a, b = work(n.left), work(n.right)
        if isinstance(n.op, ast.Pow):
            if abs(b) > 4096: sys.exit("The power is too big")
            return a ** b
        return OPS[type(n.op)](a, b)
    sys.exit("Only numbers and + - * / // % ** ( )")
print(work(ast.parse(sys.argv[1], mode="eval").body))`;
