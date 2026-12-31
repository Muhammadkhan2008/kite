export const ENV_FILE = /(^|\/)\.env(\.[\w-]+)?$/i;
/** File names that hold credentials or signing material. */
const SECRET =
	/(^|\/)(\.env(\..*)?|\.envrc|\.git\/config|\.git-credentials|\.(docker|kube)\/config(\.json)?|\.npmrc|\.netrc|\.pypirc|id_(rsa|ed25519|ecdsa|dsa)|credentials(\.json)?|secrets?\.(json|ya?ml|toml)|service-account.*\.json|google-services\.json|keystore\.properties|.*\.(pem|key|p12|pfx|jks|keystore|ppk|asc|gpg))$/i;

/** Options that make grep step over the same files. */
export const GREP_STEPS_OVER = [
	...[".docker", ".kube"].map((name) => `--exclude-dir=${name}`),
	...[
		".env*",
		".git-credentials",
		".npmrc",
		".netrc",
		".pypirc",
		"id_rsa",
		"id_ed25519",
		"id_ecdsa",
		"id_dsa",
		"credentials*",
		"secret*",
		"service-account*",
		"google-services.json",
		"keystore.properties",
		...["pem", "key", "p12", "pfx", "jks", "keystore"].map((it) => `*.${it}`),
		...["ppk", "asc", "gpg"].map((it) => `*.${it}`),
	].map((name) => `--exclude='${name}'`),
].join(" ");

/**
 * True for files that must not leave the phone with Kite Cloud: keys,
 * keystores, .env files and other credentials.
 * @param {string} path relative path
 */
export function isSecretPath(path) {
	const clean = String(path || "").replace(/\\/g, "/");
	if (/(^|\/)\.env\.(example|sample|template)$/i.test(clean)) return false;
	return SECRET.test(clean);
}

export function secretRefusal(path) {
	return `${path} looks like a secret (keys, keystore or credentials), so Kite does not send it to Kite Cloud. ${ENV_FILE.test(path) ? `\`cat ${path}\` shows the names in it with hidden values. ` : ""}Ask the user to check it, or work around it without reading it.`;
}
