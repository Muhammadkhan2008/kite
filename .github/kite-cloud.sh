cd "$GITHUB_WORKSPACE" && cd '.' || exit 97
echo "@@KITE start"
(
uname -s; node --version; cd examples/studyboard && node --test 2>&1 | grep -E "^(#|ℹ) (pass|fail)"; tail -1 ../start-check.js; node ../start-check.js; exit 3
)
code=$?
echo
echo "@@KITE exit $code"
exit $code
