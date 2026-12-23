/** Alpine has no package for Kotlin, so its compiler comes from Maven Central. */
const VERSION = "2.2.21";

const MIRRORS = [
	"https://repo1.maven.org/maven2/org/jetbrains",
	"https://maven-central.storage-download.googleapis.com/maven2/org/jetbrains",
];

/** Each file: its name for the compiler, its place in the repository, SHA-256. */
const JARS = [
	[
		"kotlin-compiler",
		`kotlin/kotlin-compiler-embeddable/${VERSION}/kotlin-compiler-embeddable-${VERSION}`,
		"9588fa696ac5507af764fd5660df6894185e12704ec1bc3f5cb772af4987f295",
	],
	[
		"kotlin-stdlib",
		`kotlin/kotlin-stdlib/${VERSION}/kotlin-stdlib-${VERSION}`,
		"6558a3d233da56a20934b32159f9db5f86ed5816ef098f78a2c223dc6abb79dd",
	],
	[
		"kotlin-script-runtime",
		`kotlin/kotlin-script-runtime/${VERSION}/kotlin-script-runtime-${VERSION}`,
		"2b1519b427b514d1536c1b425674b03fe914af637924028e9959c6625442df51",
	],
	[
		"kotlin-daemon",
		`kotlin/kotlin-daemon-embeddable/${VERSION}/kotlin-daemon-embeddable-${VERSION}`,
		"91c0673c22e44b054ae0314d323860ebe1f3aff3f0ebc74fff82c4733dde09be",
	],
	[
		"kotlin-reflect",
		"kotlin/kotlin-reflect/1.6.10/kotlin-reflect-1.6.10",
		"3277ac102ae17aad10a55abec75ff5696c8d109790396434b496e75087854203",
	],
	[
		"kotlinx-coroutines",
		"kotlinx/kotlinx-coroutines-core-jvm/1.8.0/kotlinx-coroutines-core-jvm-1.8.0",
		"9860906a1937490bf5f3b06d2f0e10ef451e65b95b269f22daf68a3d1f5065c5",
	],
	[
		"annotations",
		"annotations/13.0/annotations-13.0",
		"ace2a10dc8e2d5fd34925ecac03e4988b2c0f851650c94b8cef49ba1bd111478",
	],
];

const FOLDER = "/opt/kotlin/lib";
const LAUNCHER = `#!/bin/sh\\nexec java -Xmx512M -cp "${FOLDER}/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -kotlin-home /opt/kotlin "$@"\\n`;

export default {
	needs: `Kotlin ${VERSION} (65 MB) from Maven Central and the Alpine package "openjdk17"`,
	/** Shell commands. The last file is `kotlinc`, so half an install is none. */
	install: [
		"apk add openjdk17",
		`mkdir -p ${FOLDER}`,
		`jar() { for site in ${MIRRORS.join(" ")}; do wget -O ${FOLDER}/part "$site/$2.jar" && echo "$3  ${FOLDER}/part" | sha256sum -c && mv ${FOLDER}/part "${FOLDER}/$1.jar" && return; done; echo "Kotlin could not be downloaded."; return 1; }`,
		...JARS.map((jar) => `jar ${jar.join(" ")}`),
		`printf '${LAUNCHER}' > /usr/local/bin/kotlinc`,
		"chmod +x /usr/local/bin/kotlinc",
	].join(" && "),
};
