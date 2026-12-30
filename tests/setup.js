import { Storage } from "happy-dom";

// Kite always has a localStorage; Node alone does not.
if (typeof window === "undefined") {
	Object.defineProperty(globalThis, "localStorage", {
		value: new Storage(),
		configurable: true,
		writable: true,
	});
}

// Node 25+ defines localStorage/sessionStorage globally but leaves them
// undefined without --localstorage-file, which stops Vitest from installing
// happy-dom's implementations on the global object.
if (typeof window !== "undefined") {
	for (const key of ["localStorage", "sessionStorage"]) {
		Object.defineProperty(globalThis, key, {
			value: new Storage(),
			configurable: true,
		});
	}
}
