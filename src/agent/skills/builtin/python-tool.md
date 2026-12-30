---
name: python-tool
description: Write a Python script or command line tool that others can use safely.
icon: python
words: python script, python tool, command line tool
---

1. Ask what goes in, what comes out, how often it runs and what must never happen (overwriting, sending twice).
2. One file for small things. argparse with help and examples, main() that returns the exit code, functions that can be tested without the command line. pathlib, type hints. The standard library first; anything else goes in requirements.txt with a version, in .venv (venv_make).
3. It says what it did and how many. Errors go to stderr in words people understand, with exit code 1; no traceback for a missing file.
4. Anything that deletes, moves or sends has --dry-run and shows it first. Write to a temporary file and rename it at the end. Running it twice does no harm.
5. Settings and keys from the environment, never in the code.
6. Try it with an empty file, a big one, names with spaces and اردو, and without rights. Add tests for the core (pytest_run).
7. For a schedule: cron_add with full paths and a log file.
