import {
	flag,
	maybe,
	name,
	names,
	option,
	path,
	paths,
	raw,
	sh,
	shell,
	text,
	tool,
} from "./kit";

const IN = path("Folder of the project", ".");
const EXTRA = maybe(shell("More arguments, as in a shell"));
/** The project's own Python when it has one. */
const PY = raw(
	`$(for p in .venv/bin/python venv/bin/python; do [ -x "$p" ] && echo "$p" && exit; done; echo python3)`,
);

/** Makes .venv. Debian and Ubuntu leave out the part of Python that does it. */
const VENV = raw(
	`{ python3 -m venv .venv >/dev/null 2>&1 || { sudo -n env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3-venv >/dev/null 2>&1; python3 -m venv .venv; }; }`,
);
/** The system's Python takes no packages: the project gets its own first. */
const OWN = raw(`{ [ "${PY}" != python3 ] || ${VENV}; }`);
/** Goes before a command that runs a module of Python: installs it once. */
const has = (module, packages = [module]) =>
	sh`{ ${PY} -c ${`import ${module}`} 2>/dev/null || { ${OWN} && ${PY} -m pip install -q --disable-pip-version-check ${packages}; }; }`;

const py = (toolName, description, params, command, options) =>
	tool(
		toolName,
		description,
		{ ...params, folder: IN },
		(args) => sh`cd ${args.folder} && ${command(args)}`,
		{ needs: "python3", timeout: 600, ...options },
	);

export default [
	py(
		"python_info",
		"Version of Python and which one the project uses",
		{},
		() =>
			sh`${PY} -I -c ${"import sys; print(sys.version); print(sys.executable)"}`,
	),
	py(
		"python_run",
		"Run a Python file that ends by itself",
		{ file: path("The file, from that folder"), more: EXTRA },
		({ file, more }) => sh`${PY} ${file} ${raw(more || "")}`,
	),
	py(
		"python_eval",
		"Run a few lines of Python",
		{ code: text("The code; show results with print") },
		({ code }) => sh`${PY} -c ${code}`,
	),
	py(
		"python_check",
		"Whether Python files have a syntax error",
		{ files: paths("Files, from that folder") },
		({ files }) =>
			sh`${PY} -I -c ${`import ast, sys\nbad = 0\nfor f in sys.argv[1:]:\n    try: ast.parse(open(f, encoding="utf-8").read(), f); print("ok", f)\n    except SyntaxError as e: bad = 1; print("ERROR", f, "line", e.lineno, e.msg)\nsys.exit(bad)`} ${files}`,
		{ words: "lint" },
	),
	py(
		"venv_make",
		"Make the project's own Python environment in .venv",
		{},
		() => sh`${VENV} && .venv/bin/python -V`,
		{ words: "virtualenv" },
	),
	py(
		"pip_install",
		"Install Python packages in the project's environment",
		{ packages: names("Like flask or django==5.0") },
		({ packages }) => sh`${OWN} && ${PY} -m pip install -- ${packages}`,
	),
	py(
		"pip_install_file",
		"Install the packages of requirements.txt",
		{ file: path("The file", "requirements.txt") },
		({ file }) => sh`${OWN} && ${PY} -m pip install -r ${file}`,
	),
	py(
		"pip_remove",
		"Remove Python packages",
		{ packages: names("Packages") },
		({ packages }) => sh`${PY} -m pip uninstall -y -- ${packages}`,
		{ words: "uninstall" },
	),
	py("pip_list", "Installed Python packages", {}, () => sh`${PY} -m pip list`),
	py(
		"pip_outdated",
		"Python packages with a newer version",
		{},
		() => sh`${PY} -m pip list --outdated`,
	),
	py(
		"pip_show",
		"Version, licence and needs of an installed package",
		{ package: name("The package") },
		(args) => sh`${PY} -m pip show -- ${args.package}`,
	),
	py(
		"pip_freeze",
		"Write the installed versions to requirements.txt",
		{ file: path("The file", "requirements.txt") },
		({ file }) => sh`${PY} -m pip freeze > ${file} && wc -l ${file}`,
	),
	py(
		"pip_check",
		"Packages that do not fit together",
		{},
		() => sh`${PY} -m pip check`,
	),
	py(
		"pytest_run",
		"Run tests with pytest",
		{
			files: maybe(paths("Only these files")),
			only: maybe(text("Only tests whose name has this")),
		},
		({ files, only }) =>
			sh`${has("pytest")} && ${PY} -m pytest -q ${option("-k", only)} ${files}`,
		{ words: "test unit" },
	),
	py(
		"unittest_run",
		"Run Python's own unit tests",
		{},
		() => sh`${PY} -m unittest discover -v`,
		{ words: "test" },
	),
	py(
		"ruff_check",
		"Mistakes in Python code",
		{ files: paths("Files", ["."]), fix: maybe(flag("Repair what it can")) },
		({ files, fix }) =>
			sh`${has("ruff")} && ${PY} -m ruff check ${option("--fix", fix)} -- ${files}`,
		{ words: "lint flake8" },
	),
	py(
		"ruff_format",
		"Format Python code",
		{ files: paths("Files", ["."]) },
		({ files }) => sh`${has("ruff")} && ${PY} -m ruff format -- ${files}`,
		{ words: "black style" },
	),
	py(
		"mypy_check",
		"Type errors in Python code",
		{ files: paths("Files", ["."]) },
		({ files }) => sh`${has("mypy")} && ${PY} -m mypy -- ${files}`,
		{ words: "types" },
	),
	py(
		"django_manage",
		"A command of Django's manage.py",
		{ step: name("Like migrate, makemigrations, check or test"), more: EXTRA },
		({ step, more }) => sh`${PY} manage.py ${step} ${raw(more || "")}`,
	),
	py(
		"django_create",
		"Start a new Django project here",
		{ project: name("Its name, letters only") },
		({ project }) =>
			sh`${has("django")} && ${PY} -m django startproject ${project} .`,
		{ words: "scaffold" },
	),
	py(
		"fastapi_create",
		"Start a small FastAPI backend with a health check",
		{ project: path("New folder") },
		({ project }) =>
			sh`mkdir ${project} && cd ${project} && ${VENV} && .venv/bin/pip install -q fastapi uvicorn && printf '%s\n' ${FASTAPI} > main.py && printf 'fastapi\nuvicorn\n' > requirements.txt && .venv/bin/python -c 'import main' && ls && echo ${"Start: .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000"}`,
		{ words: "api server scaffold" },
	),
	py(
		"jupyter_run",
		"Run every cell of a notebook and keep the results",
		{ file: path("The .ipynb file") },
		({ file }) =>
			sh`${has("nbconvert", ["jupyter-core", "nbconvert", "ipykernel"])} && ${PY} -m jupyter nbconvert --to notebook --execute --inplace ${file}`,
		{ words: "notebook" },
	),
];

const FASTAPI = `from fastapi import FastAPI

app = FastAPI()


@app.get("/health")
def health():
    return {"ok": True}`;
