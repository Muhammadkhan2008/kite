cd "$GITHUB_WORKSPACE" && cd '.' || exit 97
echo "@@KITE start"
(
uname -s; cd examples/studyboard && node --test 2>&1 | grep -E "(pass|fail) "
)
code=$?
echo
echo "@@KITE exit $code"
exit $code
