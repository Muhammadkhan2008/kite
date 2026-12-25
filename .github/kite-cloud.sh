cd "$GITHUB_WORKSPACE" && cd '.' || exit 97
echo "@@KITE start"
(
uname -s; adb shell getprop ro.build.version.release; adb shell getprop ro.product.cpu.abi; adb shell pm list packages | wc -l
)
code=$?
echo
echo "@@KITE exit $code"
exit $code
