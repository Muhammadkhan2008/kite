import {
	flag,
	maybe,
	name,
	num,
	oneOf,
	option,
	path,
	paths,
	raw,
	sh,
	text,
	tool,
} from "./kit";

const READ = { reads: true };
const HERE = path("Folder", ".");
/** Folders that hold no work of the user. */
const SKIP = raw(
	String.raw`\( -name node_modules -o -name .git -o -name .venv -o -name __pycache__ \) -prune -o`,
);

export default [
	tool(
		"file_info",
		"Size, owner, rights and dates of files",
		{ paths: paths("Files") },
		({ paths }) =>
			sh`for f in ${paths}; do stat -c '%n  %s bytes  %A %U:%G  changed %y' "$f"; done`,
		READ,
	),
	tool(
		"file_type",
		"What kind of file it is, from its content",
		{ paths: paths("Files") },
		({ paths }) => sh`file -b ${paths}`,
		{ ...READ, needs: "file" },
	),
	tool(
		"file_tree",
		"Folders and files as a tree with sizes",
		{ path: HERE, depth: num("Levels", 3) },
		({ path, depth }) =>
			sh`find ${path} -maxdepth ${depth} ${SKIP} -printf ${"%p\t%y\t%s\n"} | sort | head -n 500 | awk -F "\t" ${'$2 == "d" { print $1 "/"; next } { print $1 "  " $3 " bytes" }'}`,
		READ,
	),
	tool(
		"find_files",
		"Files whose name matches a pattern",
		{ pattern: text("Like *.js or *test*"), path: HERE },
		({ pattern, path }) =>
			sh`find ${path} ${SKIP} -iname ${pattern} -print | head -n 300`,
		READ,
	),
	tool(
		"find_big_files",
		"The biggest files",
		{ path: HERE, count: num("How many", 20) },
		({ path, count }) =>
			sh`find ${path} -type f -exec du -k {} + | sort -rn | head -n ${count} | awk '{size=$1; sub(/^[0-9]+[ \t]+/, ""); printf "%8.1f MB  %s\n", size/1024, $0}'`,
		READ,
	),
	tool(
		"find_recent_files",
		"Files changed in the last minutes",
		{ path: HERE, minutes: num("How long ago at most", 60) },
		({ path, minutes }) =>
			sh`find ${path} ${SKIP} -type f -mmin ${`-${minutes}`} -print | head -n 300`,
		{ ...READ, words: "modified latest new" },
	),
	tool(
		"find_empty",
		"Empty files and folders",
		{ path: HERE },
		({ path }) => sh`find ${path} ${SKIP} -empty -print | head -n 300`,
		READ,
	),
	tool(
		"find_duplicates",
		"Files with the same content",
		{ path: HERE },
		({ path }) =>
			sh`find ${path} ${SKIP} -type f -size +0 -exec md5sum {} + | sort | awk '{hash=$1; sub(/^[^ ]+ +/, ""); if (hash == last) { if (!shown) print "\n" before; print; shown = 1 } else shown = 0; last = hash; before = $0}'`,
		READ,
	),
	tool(
		"find_broken_links",
		"Links that lead nowhere",
		{ path: HERE },
		({ path }) => sh`find ${path} -type l ! -exec test -e {} \; -print`,
		READ,
	),
	tool(
		"file_head",
		"The first lines of a file",
		{ path: path("File"), lines: num("How many", 40) },
		({ path, lines }) => sh`head -n ${lines} ${path}`,
		READ,
	),
	tool(
		"file_tail",
		"The last lines of a file, such as a log",
		{ path: path("File"), lines: num("How many", 60) },
		({ path, lines }) => sh`tail -n ${lines} ${path}`,
		READ,
	),
	tool(
		"count_lines",
		"Lines, words and bytes of files",
		{ paths: paths("Files") },
		({ paths }) => sh`wc ${paths}`,
		READ,
	),
	tool(
		"code_size",
		"Files and lines of code for each kind of file",
		{ path: HERE },
		({ path }) =>
			sh`find ${path} ${SKIP} -type f -size -2000k -name '*.*' -exec wc -l {} + | awk '$2 != "total" {n=$1; sub(/.*\./, ""); if (length($0) < 9 && $0 !~ /\//) {files[$0]++; lines[$0]+=n}} END {for (k in files) printf "%8d lines %6d files  .%s\n", lines[k], files[k], k}' | sort -rn | head -n 40`,
		{ ...READ, words: "loc cloc statistics languages" },
	),
	tool(
		"folder_sizes",
		"How much room each folder takes",
		{ path: HERE, count: num("How many", 25) },
		({ path, count }) =>
			sh`du -k -d 1 ${path} | sort -rn | head -n ${count} | awk '{size=$1; sub(/^[0-9]+[ \t]+/, ""); printf "%8.1f MB  %s\n", size/1024, $0}'`,
		READ,
	),
	tool(
		"checksum",
		"SHA-256 of files",
		{ paths: paths("Files") },
		({ paths }) => sh`sha256sum ${paths}`,
		{ ...READ, words: "hash md5 verify" },
	),
	tool(
		"compare_files",
		"Differences between two files",
		{ first: path("One file"), second: path("The other file") },
		({ first, second }) =>
			sh`diff -u ${first} ${second} && echo "They are the same"`,
		{ ...READ, words: "diff" },
	),
	tool(
		"compare_folders",
		"Which files differ between two folders",
		{ first: path("One folder"), second: path("The other folder") },
		({ first, second }) =>
			sh`diff -rq ${first} ${second} && echo "They are the same"`,
		{ ...READ, words: "diff" },
	),
	tool(
		"hex_dump",
		"The bytes of a file",
		{
			path: path("File"),
			from: num("First byte", 0),
			count: num("How many", 256),
		},
		({ path, from, count }) =>
			sh`od -A d -t x1z -j ${from} -N ${count} ${path}`,
		{ ...READ, words: "binary" },
	),
	tool(
		"path_exists",
		"Whether files or folders are there",
		{ paths: paths("Files or folders") },
		({ paths }) =>
			sh`for f in ${paths}; do if [ -d "$f" ]; then echo "folder  $f"; elif [ -e "$f" ]; then echo "file    $f"; else echo "missing $f"; fi; done`,
		READ,
	),
	tool(
		"copy_files",
		"Copy files or folders. An existing file is not replaced unless replace is true",
		{
			from: paths("What to copy"),
			to: path("New name, or the folder they go to"),
			replace: maybe(flag("Replace existing files")),
		},
		({ from, to, replace }) =>
			sh`cp -a ${raw(replace ? "" : "-i")} -- ${from} ${to} < /dev/null`,
	),
	tool(
		"move_files",
		"Move or rename files or folders. An existing file is not replaced",
		{
			from: paths("What to move"),
			to: path("New name, or the folder they go to"),
		},
		({ from, to }) => sh`mv -i -- ${from} ${to} < /dev/null`,
		{ words: "rename" },
	),
	tool(
		"make_folders",
		"Make folders, with the ones above them",
		{ paths: paths("New folders") },
		({ paths }) => sh`mkdir -p -- ${paths}`,
		{ words: "mkdir directory" },
	),
	tool(
		"delete_files",
		"Delete files or folders for good",
		{ paths: paths("What to delete") },
		({ paths }) => sh`rm -r -- ${paths}`,
		{ words: "remove rm" },
	),
	tool(
		"set_rights",
		"Change who may read, write or run files (chmod)",
		{
			paths: paths("Files or folders"),
			mode: name("Like 644, 755 or u+x"),
			inside: maybe(flag("Also everything inside")),
		},
		({ paths, mode, inside }) =>
			sh`chmod ${option("-R", inside)} ${mode} -- ${paths}`,
		{ words: "permissions executable" },
	),
	tool(
		"set_owner",
		"Change the owner of files (chown)",
		{
			paths: paths("Files or folders"),
			owner: name("Like www-data:www-data"),
			inside: maybe(flag("Also everything inside")),
		},
		({ paths, owner, inside }) =>
			sh`sudo -n chown ${option("-R", inside)} ${owner} -- ${paths}`,
		{ on: "vm" },
	),
	tool(
		"make_link",
		"A symbolic link",
		{ target: path("What it leads to"), link: path("The new link") },
		({ target, link }) =>
			sh`to=$(realpath -e -- ${target}) && ln -s -- "$to" ${link} && ls -l ${link}`,
		{ words: "symlink ln" },
	),
	tool(
		"rename_many",
		"Replace a text in the names of files in one folder. Shows what it would do, unless really is true",
		{
			path: HERE,
			find: text("Text in the names"),
			put: text("New text", ""),
			really: maybe(flag("Rename them")),
		},
		({ path, find, put, really }) =>
			sh`find ${path} -maxdepth 1 -name ${`*${find.replace(/[*?[\]\\]/g, "\\$&")}*`} | FIND=${find} PUT=${put || raw("''")} REALLY=${really ? "1" : raw("''")} python3 -I -c ${RENAME}`,
		{ needs: "python3" },
	),
	tool(
		"split_file",
		"Cut a big file into parts",
		{ path: path("File"), size: name("Size of a part, like 10M", "10M") },
		({ path, size }) =>
			sh`split -b ${size} -- ${path} ${`${path}.part-`} && ls -l ${path}.part-*`,
	),
	tool(
		"join_files",
		"Put files together into one",
		{ from: paths("Files in order"), to: path("New file") },
		({ from, to }) => sh`cat -- ${from} > ${to} && wc -c ${to}`,
		{ words: "concatenate merge" },
	),
	tool(
		"line_endings",
		"Change a file to Unix or Windows line endings",
		{ paths: paths("Files"), to: oneOf(["unix", "windows"], "Which", "unix") },
		({ paths, to }) =>
			to === "unix"
				? sh`sed -i 's/\r$//' ${paths}`
				: sh`sed -i 's/\r$//; s/$/\r/' ${paths}`,
		{ words: "crlf lf" },
	),
	tool(
		"to_utf8",
		"Change the text encoding of a file to UTF-8",
		{ path: path("File"), from: name("Its encoding", "WINDOWS-1252") },
		({ path, from }) =>
			sh`new=$(mktemp) && iconv -f ${from} -t UTF-8 ${path} > "$new" && cat "$new" > ${path}; code=$?; rm -f "$new"; exit $code`,
		{ needs: "iconv", words: "charset encoding" },
	),
	tool(
		"backup_folder",
		"A dated copy of a file or folder next to it",
		{ path: path("What to keep") },
		({ path }) =>
			sh`to=${path.replace(/\/+$/, "")}.backup-$(date +%Y%m%d-%H%M%S) && cp -a -- ${path} "$to" && echo "$to"`,
	),
];

const RENAME = `import os, sys
find, put, really = os.environ["FIND"], os.environ["PUT"], os.environ["REALLY"]
for old in sys.stdin.read().splitlines():
    folder, base = os.path.split(old)
    new = os.path.join(folder, base.replace(find, put))
    if new == old: continue
    if os.path.exists(new): print("exists, left alone:", new); continue
    print(old, "->", new)
    if really: os.rename(old, new)`;
