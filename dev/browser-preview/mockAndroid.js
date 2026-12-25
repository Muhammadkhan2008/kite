// Browser-only stand-in for the Android WebView bridge, used to preview the UI
// on a desktop browser. It is never bundled into the app.
(() => {
	const calls = [];
	const files = new Map();
	const root = "file:///data/user/0/com.preview/files";
	window.__nativeCalls = calls;
	const reply = (id, status, data, keep = false) =>
		setTimeout(() => window.Android.callback({ id, status, data, keep }), 0);
	const handlers = {
		"BuildInfo.init": () => ({
			packageName: "com.preview",
			version: "preview",
			versionCode: 1,
			displayName: "Kite",
			name: "Kite",
			debug: true,
		}),
		"System.get-available-encodings": () => ({
			"UTF-8": { label: "UTF-8", aliases: ["utf8"], name: "UTF-8" },
		}),
		"System.get-android-version": () => 34,
		"System.getInstaller": () => "preview",
		"BuildInfo.getInfo": () => ({
			packageName: "com.preview",
			version: "preview",
			versionCode: 1,
			displayName: "Kite",
			debug: true,
		}),
		"Device.getDeviceInfo": () => ({
			platform: "Android",
			version: "14",
			model: "Preview",
		}),
		"System.getFilesDir": () => "/data/user/0/com.preview/files",
		"File.requestAllPaths": () => ({
			applicationDirectory: "file:///android_asset/",
			dataDirectory: `${root}/`,
			applicationStorageDirectory: "file:///data/user/0/com.preview/",
			cacheDirectory: "file:///data/user/0/com.preview/cache/",
			externalDataDirectory: `${root}/`,
		}),
	};
	window.Android = {
		exec(secret, service, action, argsJson, id) {
			const args = JSON.parse(argsJson || "[]");
			calls.push(`${service}.${action}`);
			const handler = handlers[`${service}.${action}`];
			if (handler) {
				reply(id, 1, handler(args));
				return true;
			}
			if (service === "File") {
				fileCall(action, args, id);
				return true;
			}
			if (
				[
					"System.get-intent",
					"System.set-intent-handler",
					"SDcard.watch file",
				].includes(`${service}.${action}`)
			) {
				return true;
			}
			if (service === "System" && action === "realPlace") {
				const [folder, file] = args.map(norm);
				reply(id, 1, file.slice(folder.length + 1));
				return true;
			}
			if (service === "System" && action === "has-permission") {
				reply(id, 1, true);
				return true;
			}
			if (service === "SDcard" && action === "stats") {
				const path = norm(args[0]);
				const node = fs.get(path);
				if (!node) reply(id, 2, "File not found");
				else
					reply(id, 1, {
						name: path.split("/").pop(),
						isFile: !node.dir,
						isDirectory: !!node.dir,
						isLink: false,
						size: node.data?.length || 0,
						length: node.data?.length || 0,
						modifiedDate: node.mtime || Date.now(),
						canRead: true,
						canWrite: true,
						exists: true,
					});
				return true;
			}
			reply(id, 1, null);
			return true;
		},
	};
	const fs = new Map([["/", { dir: true }]]);
	const enc = new TextEncoder();
	function norm(value) {
		let path = String(value || "");
		path = path
			.replace(/^.*__cdvfile_[a-z]+__/, "")
			.replace(/^cdvfile:\/\/localhost\/[a-z]+/, "");
		path = path.replace(/^file:\/\//, "");
		path = decodeURIComponent(path).replace(/\/+$/, "") || "/";
		return path;
	}
	function ensureDir(path) {
		const parts = path.split("/").filter(Boolean);
		let current = "";
		for (const part of parts) {
			current += `/${part}`;
			if (!fs.has(current)) fs.set(current, { dir: true });
		}
	}
	function entry(path) {
		const node = fs.get(path);
		return {
			name: path === "/" ? "" : path.split("/").pop(),
			fullPath: node?.dir && path !== "/" ? `${path}/` : path,
			nativeURL: `file://${path.split("/").map(encodeURIComponent).join("/")}${node?.dir && path !== "/" ? "/" : ""}`,
			isDirectory: !!node?.dir,
			isFile: !node?.dir,
			filesystemName: "root",
		};
	}
	ensureDir("/data/user/0/com.preview/files");
	ensureDir("/data/user/0/com.preview/cache");
	ensureDir("/storage/emulated/0");
	function fileCall(action, args, id) {
		const ok = (data) => reply(id, 1, data);
		const fail = (code = 1) => reply(id, 2, code);
		switch (action) {
			case "requestAllFileSystems":
				return ok([
					{
						...entry("/"),
						filesystemName: "root",
						name: "",
						fullPath: "/",
						nativeURL: "file:///",
					},
				]);
			case "requestFileSystem":
				return ok({ name: "root", root: entry("/") });
			case "resolveLocalFileSystemURI": {
				const path = norm(args[0]);
				return fs.has(path) ? ok(entry(path)) : fail(1);
			}
			case "getFile":
			case "getDirectory": {
				const rel = String(args[1] || "").replace(/\/+$/, "");
				// As on Android: a name is no address, "%20" stays in it.
				const path = rel.startsWith("/") ? rel : `${norm(args[0])}/${rel}`;
				const options = args[2] || {};
				if (!fs.has(path)) {
					if (!options.create) return fail(1);
					ensureDir(path.split("/").slice(0, -1).join("/") || "/");
					fs.set(
						path,
						action === "getDirectory"
							? { dir: true }
							: { data: new Uint8Array(), mtime: Date.now() },
					);
				} else if (options.create && options.exclusive) {
					return fail(12);
				}
				return ok(entry(path));
			}
			case "getFileMetadata": {
				const path = norm(args[0]);
				const node = fs.get(path);
				if (!node) return fail(1);
				return ok({
					name: path.split("/").pop(),
					size: node.data?.length || 0,
					lastModifiedDate: node.mtime || Date.now(),
					type: "text/plain",
					fullPath: path,
				});
			}
			case "getParent":
				return ok(
					entry(norm(args[0]).split("/").slice(0, -1).join("/") || "/"),
				);
			case "readEntries": {
				const dir = norm(args[0]);
				const prefix = dir === "/" ? "/" : `${dir}/`;
				return ok(
					[...fs.keys()]
						.filter(
							(key) =>
								key !== dir &&
								key.startsWith(prefix) &&
								!key.slice(prefix.length).includes("/"),
						)
						.map(entry),
				);
			}
			case "readAsArrayBuffer":
			case "readAsBinaryString":
			case "readAsText":
			case "readAsDataURL": {
				const path = norm(args[0]);
				const node = fs.get(path);
				if (!node || node.dir) return fail(1);
				const bytes = node.data;
				const start =
					typeof args[args.length - 2] === "number" ? args[args.length - 2] : 0;
				const end =
					typeof args[args.length - 1] === "number"
						? args[args.length - 1]
						: bytes.length;
				const slice = bytes.slice(start, end);
				let binary = "";
				for (const byte of slice) binary += String.fromCharCode(byte);
				if (action === "readAsText") return ok(new TextDecoder().decode(slice));
				if (action === "readAsDataURL")
					return ok(`data:text/plain;base64,${btoa(binary)}`);
				return ok({
					kind: action === "readAsArrayBuffer" ? "arrayBuffer" : "binaryString",
					data: btoa(binary),
				});
			}
			case "write": {
				const path = norm(args[0]);
				const isBinary = args[3];
				const bytes = isBinary
					? Uint8Array.from(atob(args[1]), (c) => c.charCodeAt(0))
					: enc.encode(String(args[1] ?? ""));
				const node = fs.get(path) || { data: new Uint8Array() };
				const position = args[2] || 0;
				// As on Android: what was behind the new bytes is gone.
				const merged = new Uint8Array(position + bytes.length);
				merged.set(node.data.slice(0, position));
				merged.set(bytes, position);
				fs.set(path, { data: merged, mtime: Date.now() });
				return ok(bytes.length);
			}
			case "truncate": {
				const path = norm(args[0]);
				const node = fs.get(path);
				if (node) node.data = node.data.slice(0, args[1]);
				return ok(args[1]);
			}
			case "remove":
			case "removeRecursively": {
				const path = norm(args[0]);
				for (const key of [...fs.keys()])
					if (key === path || key.startsWith(`${path}/`)) fs.delete(key);
				return ok(null);
			}
			case "moveTo":
			case "copyTo": {
				const from = norm(args[0]);
				const to = norm(`${norm(args[1])}/${args[2] || from.split("/").pop()}`);
				const inside = (path) =>
					[...fs.keys()].filter(
						(it) => it === path || it.startsWith(`${path}/`),
					);
				// As on Android: a file is replaced without a word, a folder is not.
				const node = fs.get(to) || fs.get(from);
				if (from === to || fs.get(from).dir !== node.dir) return fail(9);
				if (node.dir && inside(to).length > 1) return fail(9);
				for (const path of inside(from)) {
					fs.set(to + path.slice(from.length), { ...fs.get(path) });
					if (action === "moveTo") fs.delete(path);
				}
				return ok(entry(to));
			}
			default:
				return ok(null);
		}
	}
	window.__mockFs = fs;
})();
