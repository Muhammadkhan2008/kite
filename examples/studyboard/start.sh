#!/bin/sh
# Works regardless of the current directory, including paths containing spaces.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "StudyBoard needs Node.js 18 or newer. Install it from https://nodejs.org/" >&2
  exit 1
fi
exec node launch.js
