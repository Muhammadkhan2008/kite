import Url from "utils/Url";

const PROFILE_PREFIX = "profile-";

export function getSftpProfileId(url) {
	if (!/^sftp:/i.test(url || "")) return null;
	try {
		const { hostname, username, password, query } = Url.decodeUrl(url);
		const hasLegacyCredentials =
			username || password || query?.keyFile || query?.passPhrase;
		return hostname?.startsWith(PROFILE_PREFIX) && !hasLegacyCredentials
			? hostname
			: null;
	} catch {
		return null;
	}
}

export function createSftpProfileUrl(profileId, pathname = "/") {
	return Url.formate({
		protocol: "sftp:",
		hostname: profileId,
		path: pathname || "/",
	});
}
