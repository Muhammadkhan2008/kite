# Defines `browser`, which prints how to start this machine's browser.
browser() { for name in firefox-esr firefox chromium google-chrome; do
	path=$(command -v $name) || continue
	# Ubuntu's own packages of these names only point to the snap store.
	case "$(readlink -f "$path")" in */snap*) continue ;; esac
	head -c 200 "$path" | grep -q snap && continue
	# Chrome covers the page with questions at its first start, and refuses root.
	case $name in *chrom*)
		name="$name --no-first-run --no-default-browser-check --password-store=basic"
		[ "$(id -u)" = 0 ] && name="$name --no-sandbox --test-type"
	esac
	echo "$name"; return; done; return 1; }
