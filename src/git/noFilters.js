/** Git LFS stores big files this way: a real filter, and no surprise. */
const LFS =
	"git-lfs (clean|smudge|smudge --skip|filter-process|filter-process --skip)( -- %f)?";

/**
 * Shell lines that switch off the filters a repository's own settings name:
 * Git runs them for a mere status or diff, and the folder may come from
 * someone else. The user's own filters (`git config --global`) stay.
 * @param {string} git how to call Git
 */
export default (git) => `n=\${GIT_CONFIG_COUNT:-0}
set -f
for key in $(${git} config --show-scope -z --get-regexp '^filter\\..*\\.(clean|smudge|process)$' 2>/dev/null |
	tr '\\0\\n' '\\n ' |
	awk 'NR % 2 { scope = $0; next } scope ~ /^(local|worktree)$/ && !/^[^ ]+ ${LFS}$/ { print $1 }'); do
	export "GIT_CONFIG_KEY_$n=$key" "GIT_CONFIG_VALUE_$n="
	n=$((n + 1))
	export "GIT_CONFIG_KEY_$n=\${key%.*}.required" "GIT_CONFIG_VALUE_$n=false"
	n=$((n + 1))
done
set +f
export GIT_CONFIG_COUNT=$n`;
