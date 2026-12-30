import { maybe, name, option, path, paths, sh, tool } from "./kit";

const READ = { reads: true };
const INTO = path("Folder it goes to", ".");

export default [
	tool(
		"zip_make",
		"Pack files into a ZIP file",
		{
			to: path("New ZIP file"),
			from: paths("Files and folders", ["."]),
			skip: maybe(name("Leave out what matches, like *node_modules*")),
		},
		({ to, from, skip }) =>
			sh`zip -qr ${to} ${from} ${option("-x", skip)} && ls -l ${to}`,
		{ needs: "zip", words: "compress archive" },
	),
	tool(
		"zip_list",
		"What is in a ZIP, APK or JAR file",
		{ path: path("The file") },
		({ path }) => sh`unzip -l ${path} | head -n 300`,
		{ ...READ, needs: "unzip", words: "apk jar archive" },
	),
	tool(
		"zip_open",
		"Unpack a ZIP file. Existing files stay as they are",
		{ path: path("ZIP file"), into: INTO },
		({ path, into }) =>
			sh`mkdir -p ${into} && unzip -n -q ${path} -d ${into} && ls ${into}`,
		{ needs: "unzip", words: "extract decompress" },
	),
	tool(
		"zip_test",
		"Whether a ZIP file is whole",
		{ path: path("ZIP file") },
		({ path }) => sh`unzip -tq ${path}`,
		{ ...READ, needs: "unzip", words: "verify broken" },
	),
	tool(
		"tar_make",
		"Pack files into a .tar.gz file",
		{
			to: path("New file, ending in .tar.gz"),
			from: paths("Files and folders", ["."]),
			skip: maybe(name("Leave out what matches, like node_modules")),
		},
		({ to, from, skip }) =>
			sh`tar czf ${to} ${option("--exclude=", skip)} -- ${from} && ls -l ${to}`,
		{ words: "compress archive tgz" },
	),
	tool(
		"tar_list",
		"What is in a .tar file, also a compressed one",
		{ path: path("The file") },
		({ path }) => sh`tar tvf ${path} | head -n 300`,
		{ ...READ, words: "tgz archive" },
	),
	tool(
		"tar_open",
		"Unpack a .tar file, also a compressed one. Existing files stay as they are",
		{ path: path("The file"), into: INTO },
		({ path, into }) =>
			sh`mkdir -p ${into} && tar xf ${path} --skip-old-files -C ${into} && ls ${into}`,
		{ words: "extract tgz decompress" },
	),
	tool(
		"gzip_file",
		"Compress one file and keep the original",
		{ path: path("The file") },
		({ path }) =>
			sh`gzip -9c ${path} > ${`${path}.gz`} && ls -l ${path} ${`${path}.gz`}`,
		{ words: "compress" },
	),
	tool(
		"gzip_open",
		"Unpack a .gz file and keep the original",
		{ path: path("The .gz file"), to: path("New file") },
		({ path, to }) => sh`gzip -dc ${path} > ${to} && ls -l ${to}`,
		{ words: "decompress gunzip" },
	),
	tool(
		"seven_zip_open",
		"Unpack a 7z, RAR or ISO file",
		{ path: path("The file"), into: INTO },
		({ path, into }) => sh`7z x -aos ${`-o${into}`} ${path}`,
		{ needs: "7z", words: "rar extract iso" },
	),
];
