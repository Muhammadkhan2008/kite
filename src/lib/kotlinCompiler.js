/** Alpine has no package for Kotlin: a script that comes with Kite gets it. */
export default {
	needs:
		'Kotlin 2.2.21 (65 MB) from Maven Central and the Alpine package "openjdk17-jdk"',
	install: "sh /usr/local/share/kite-apk/kotlin.sh",
};
