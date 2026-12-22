import bridge from "./bridge";

const call = bridge("SecretStore");

/** The phone's encrypted storage (Android Keystore). Rejects when there is none. */
export default {
	read: (names: string[]) => call<Record<string, string>>("read", [names]),
	write: (name: string, value: string) => call("write", [name, value]),
	remove: (name: string) => call("remove", [name]),
};
