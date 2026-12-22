/**
 * The script Termux (or another app with bash) runs once to connect: it keeps
 * its key, installs the `kite` command and gives Kite's tools to the coding
 * agents there.
 * @param {number} port
 * @param {string} key
 * @param {string} launcher the text of kite.sh
 */
export default function termuxScript(port, key, launcher) {
	const command = launcher.replace(/^#!.*\n/, "");
	return `set -e
bin="\${PREFIX:-/usr/local}/bin"
mkdir -p "$HOME/.kite" "$bin"
chmod 700 "$HOME/.kite"
(umask 077; printf '%s\\n' 'http://127.0.0.1:${port}' '${key}' > "$HOME/.kite/connection")
{
echo "#!$(command -v bash)"
cat <<'KITE_COMMAND_END'
${command}
KITE_COMMAND_END
} > "$bin/kite"
chmod 755 "$bin/kite"
"$bin/kite" connect || true
echo "Connected to Kite. Try: kite ~/storage/shared"
`;
}
