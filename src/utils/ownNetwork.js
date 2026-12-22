/** The whole name: "10.example.com" is not in the own network. */
const OWN =
	/^(localhost|0\.0\.0\.0|\[::1\]|(127|10)(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|[\w-]+\.local)$/i;

/**
 * Whether a host is this phone or a computer in its own network.
 * @param {string} hostname as URL gives it
 * @returns {boolean}
 */
export default function inOwnNetwork(hostname) {
	return OWN.test(hostname);
}
