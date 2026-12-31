import bridge from "./bridge";

const call = bridge("SecretStore");

/** Given once per page, so it is taken before any extension runs. */
let opening: Promise<string> | undefined;

async function withKey<T = void>(
	action: string,
	...args: unknown[]
): Promise<T> {
	opening ??= call<string>("open");
	return call<T>(action, [await opening, ...args]);
}

/** The phone's encrypted storage (Android Keystore). Rejects when there is none. */
export default {
	read: (names: string[]) => withKey<Record<string, string>>("read", names),
	write: (name: string, value: string) => withKey("write", name, value),
	remove: (name: string) => withKey("remove", name),
};
