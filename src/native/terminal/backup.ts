import Executor from "./Executor";

const ARCHIVE = "aterm_backup.tar";
const PARTS = "alpine .downloaded .extracted .configured axs";
/** Folders of the phone, and what programs only keep while they run. */
const LEFT_OUT =
	"data system vendor sdcard storage public apex odm product system_ext linkerconfig proc sys dev run tmp";

/**
 * Packs Linux with everything installed in it. The user's own files in
 * /public are not part of it.
 * @returns the name of the archive in Kite's own folder
 */
export async function pack() {
	await Executor.execute(`
		set -e
		cd "$PREFIX"
		rm -f aterm_backup.*
		# Android 11 also opens what --exclude leaves out, and may not.
		set -- ${PARTS.replace("alpine ", "")}
		for entry in alpine/* alpine/.[!.]*; do
			case " ${LEFT_OUT} " in *" \${entry#alpine/} "*) continue ;; esac
			if [ -e "$entry" ] || [ -L "$entry" ]; then set -- "$@" "$entry"; fi
		done
		tar -cf ${ARCHIVE} "$@" || {
			rm -f ${ARCHIVE}
			exit 1
		}
	`);
	return ARCHIVE;
}

/**
 * Unpacks the archive next to the installed Linux and looks whether it is a
 * complete one. The installed Linux stays as it is until replace().
 */
export async function unpack() {
	await Executor.execute(`
		set -e
		cd "$PREFIX"
		# Android ended Kite in the middle of replace()
		for part in ${PARTS}; do
			if [ -e "replaced/$part" ] && [ ! -e "$part" ]; then
				mv "replaced/$part" .
			fi
		done
		rm -rf restored replaced
		mkdir restored
		give_up() {
			rm -rf restored
			echo "$1" >&2
			exit 1
		}
		set -- aterm_backup.*
		[ -f "$1" ] || give_up "The backup was not found"
		tar -xf "$1" -C restored ||
			give_up "The backup could not be unpacked. It is damaged, or the phone is full. Nothing was changed."
		for part in alpine/bin/busybox .downloaded .extracted .configured; do
			[ -e "restored/$part" ] || [ -L "restored/$part" ] ||
				give_up "This is not a backup of Kite's terminal. Nothing was changed."
		done
	`);
}

/** Puts the unpacked Linux in the place of the installed one. */
export async function replace() {
	await Executor.execute(`
		set -e
		cd "$PREFIX"
		mkdir -p replaced
		for part in ${PARTS}; do
			if [ -e "$part" ] || [ -L "$part" ]; then mv "$part" replaced/; fi
			if [ -e "restored/$part" ] || [ -L "restored/$part" ]; then
				mv "restored/$part" .
			fi
		done
		rm -rf restored
		${deleting("replaced")} || true
	`);
}

/** Deletes Linux and everything installed in it. */
export async function remove() {
	const parts = `${PARTS} libtalloc.so.2 libproot-xed.so libproot.so libproot32.so`;
	await Executor.execute(`
		set -e
		cd "$PREFIX"
		for part in ${parts}; do ${deleting('"$part"')}; done
	`);
}

/** Some programs leave folders that not even their owner may change. */
function deleting(path: string) {
	return `{ rm -rf ${path} 2>/dev/null || { chmod -R u+rwX ${path}; rm -rf ${path}; }; }`;
}
