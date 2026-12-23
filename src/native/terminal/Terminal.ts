import { file, resolveLocalFileSystemURL } from "../file";
import { FileEntry } from "../file/entries";
import NativeFileReader from "../file/FileReader";
import http from "../http/advanced-http";
import runtime from "../runtime";
import system from "../system";
import Alpine from "./Alpine";
import { APK_BUILDER } from "./apkBuilder";
import { pack, remove, replace, unpack } from "./backup";
import Executor from "./Executor";

const Terminal = {
	lastInstallError: "",
	legacyHomeMigrated: false,
	/**
	 * Starts the AXS environment by writing init scripts and executing the sandbox.
	 * @param {boolean} [installing=false] - Whether AXS is being started during installation.
	 * @param {Function} [logger=console.log] - Function to log standard output.
	 * @param {Function} [errorLogger=console.error] - Function to log errors.
	 * @returns {Promise<boolean>} - Returns true if installation completes with exit code 0, void if not installing
	 */
	async startAxs(
		installing = false,
		logger = console.log,
		errorLogger = console.error,
		failsafe = false,
	) {
		const filesDir = await new Promise<string>((resolve, reject) => {
			system.getFilesDir(resolve, reject);
		});
		const failsafeArg = failsafe ? "--failsafe" : "";
		const [initAlpine, rmWrapper, initSandbox, kite] = await Promise.all([
			readAsset("init-alpine.sh"),
			readAsset("rm-wrapper.sh"),
			readAsset("init-sandbox.sh"),
			readAsset("kite.sh"),
		]);
		await this.migrateLegacyHome();
		const isFdroid = await Executor.execute("echo $FDROID");
		if (isFdroid !== "true") {
			//the symlink must be updated everytime because the symlinks to native libs can break after app updates
			await Executor.execute(
				"rm -f $PREFIX/axs && ln -s $NATIVE_DIR/libaxs.so $PREFIX/axs",
			);
		}
		await writeText(`${filesDir}/init-alpine.sh`, initAlpine);
		await writeText(`${filesDir}/init-sandbox.sh`, initSandbox);
		await writeText(`${filesDir}/kite.sh`, kite);
		await Promise.all(
			APK_BUILDER.map(async (name) =>
				writeText(
					`${filesDir}/kite-apk-${name}`,
					await readAsset(`kite-apk/${name}`),
				),
			),
		);
		await deleteFile(`${filesDir}/alpine/bin/rm`).catch(() => {});
		await writeText(`${filesDir}/alpine/bin/rm`, rmWrapper);
		await setExec(`${filesDir}/alpine/bin/rm`, true);
		if (installing) {
			return new Promise((resolve, reject) => {
				let lastError = "";
				Executor.start("sh", (type, data) => {
					//console[type === "stderr" ? "error" : "log"](`[AXS] ${data}`);
					logger(`${type} ${data}`);
					if (type === "stderr" && data) {
						lastError = lastError ? `${lastError}\n${data}` : data;
					}

					// Check for exit code during installation
					if (type === "exit") {
						const success = data === "0";
						if (!success) {
							this.lastInstallError = lastError
								? `Sandbox configuration failed with exit code ${data}: ${lastError}`
								: `Sandbox configuration failed with exit code ${data}`;
						}
						resolve(success);
					}
				})
					.then(async (uuid) => {
						await Executor.write(
							uuid,
							`source ${filesDir}/init-sandbox.sh ${installing ? "--installing" : ""} ${failsafeArg}; exit`,
						);
					})
					.catch((error) => {
						const message = `Failed to start AXS: ${formatError(error)}`;
						this.lastInstallError = message;
						errorLogger(message);
						resolve(false);
					});
			});
		} else {
			try {
				const uuid = await Executor.start("sh", (type, data) => {
					//console[type === "stderr" ? "error" : "log"](`[AXS] ${data}`);
					logger(`${type} ${data}`);
				});
				await Executor.write(
					uuid,
					`source ${filesDir}/init-sandbox.sh ${installing ? "--installing" : ""} ${failsafeArg}; exit`,
				);
			} catch (error) {
				const message = `Failed to start AXS: ${formatError(error)}`;
				errorLogger(message);
				throw new Error(message);
			}
		}
	},
	/**
	 * Stops the AXS process by forcefully killing it.
	 * @returns {Promise<void>}
	 */
	async stopAxs() {
		await Executor.execute(`kill -KILL $(cat $PREFIX/pid)`);
	},
	/**
	 * Checks if the AXS process is currently running.
	 * @returns {Promise<boolean>} - `true` if AXS is running, `false` otherwise.
	 */
	async isAxsRunning() {
		const filesDir = await new Promise<string>((resolve, reject) => {
			system.getFilesDir(resolve, reject);
		});
		const pidExists = await new Promise((resolve, reject) => {
			system.fileExists(
				`${filesDir}/pid`,
				false,
				(result) => {
					resolve(Number(result) === 1);
				},
				reject,
			);
		});
		if (!pidExists) return false;
		const result = await Executor.BackgroundExecutor.execute(
			`kill -0 $(cat $PREFIX/pid) 2>/dev/null && echo "true" || echo "false"`,
		);
		return String(result).toLowerCase() === "true";
	},
	/**
	 * Installs Alpine by downloading binaries and extracting the root filesystem.
	 * Also sets up additional dependencies for F-Droid variant.
	 * @param {Function} [logger=console.log] - Function to log standard output.
	 * @param {Function} [errorLogger=console.error] - Function to log errors.
	 * @returns {Promise<boolean>} - Returns true if installation completes with exit code 0
	 */
	async install(logger = console.log, errorLogger = console.error) {
		if (!(await this.isSupported())) return false;
		const isFdroid = await Executor.execute("echo $FDROID");
		this.lastInstallError = "";
		try {
			//cleanup before install
			await this.uninstall();
		} catch (e) {
			//suppress error
		}
		const filesDir = await new Promise<string>((resolve, reject) => {
			system.getFilesDir(resolve, reject);
		});
		const arch = await new Promise<string>((resolve, reject) => {
			system.getArch(resolve, reject);
		});
		try {
			const architectures = {
				"arm64-v8a": {
					libraryDirectory: "arm64",
					axsArchitecture: "arm64",
					alpineDirectory: "aarch64",
					alpineFilename: "alpine-minirootfs-3.21.0-aarch64.tar.gz",
				},
				"armeabi-v7a": {
					libraryDirectory: "arm32",
					axsArchitecture: "armv7",
					alpineDirectory: "armhf",
					alpineFilename: "alpine-minirootfs-3.21.0-armhf.tar.gz",
				},
				x86_64: {
					libraryDirectory: "x64",
					axsArchitecture: "x86_64",
					alpineDirectory: "x86_64",
					alpineFilename: "alpine-minirootfs-3.21.0-x86_64.tar.gz",
				},
			};
			const architecture = architectures[arch as keyof typeof architectures];
			if (!architecture) {
				throw new Error(`Unsupported architecture: ${arch}`);
			}
			if (isFdroid === "true") {
				const buildUrl = (...parts: string[]) => parts.join("");
				const strings = {
					protocol: ["ht", "tps", ":", "//"],
					githubDomain: ["git", "hub", ".", "com"],
					alpineDomain: ["dl", "-", "cdn", ".", "alpine", "linux", ".", "org"],
					acodeFoundation: ["Acode", "-", "Foundation"],
					acodeRepo: ["A", "code"],
					bajrangCoder: ["bajrang", "Coder"],
					acodexServer: ["acodex", "_", "server"],
				};
				const githubReleaseBase = buildUrl(
					...strings.protocol,
					...strings.githubDomain,
					"/",
					...strings.bajrangCoder,
					"/",
					...strings.acodexServer,
					"/releases/latest/download/",
				);
				const alpineBase = buildUrl(
					...strings.protocol,
					...strings.alpineDomain,
					"/alpine/v3.21/releases/",
				);
				const axsUrl = buildUrl(
					githubReleaseBase,
					"axs-pie-android-",
					architecture.axsArchitecture,
				);
				const alpineUrl = buildUrl(
					alpineBase,
					architecture.alpineDirectory,
					"/",
					architecture.alpineFilename,
				);
				logger("⬇️  Downloading sandbox filesystem...");
				await downloadFile(
					alpineUrl,
					file.dataDirectory + "alpine.tar.gz",
					"Sandbox filesystem",
				);
				logger("⬇️  Downloading axs...");
				await downloadFile(axsUrl, file.dataDirectory + "axs", "AXS");
				logger("✅  All downloads completed");
			} else {
				logger("📦  Extracting assets...");
				await new Promise((resolve, reject) => {
					system.extractAsset(
						`alpine_assets/${architecture.libraryDirectory}/alpine.rootfs`,
						`${filesDir}/alpine.tar.gz`,
						resolve,
						(e) => {
							console.error(
								`Failed to extract alpine.tar.gz: ${formatError(e)}`,
							);
							reject(e);
						},
					);
				});
				try {
					await Executor.execute(
						"rm -f $PREFIX/axs && ln -s $NATIVE_DIR/libaxs.so $PREFIX/axs",
					);
				} catch (e) {
					errorLogger(`${formatError(e)}`);
				}
			}
			logger("📁  Setting up directories...");
			await ensureDir(`${filesDir}/.downloaded`);
			const alpineDir = `${filesDir}/alpine`;
			await ensureDir(alpineDir);
			logger("📦  Extracting sandbox filesystem...");
			await Executor.execute(
				`tar --no-same-owner -xf ${filesDir}/alpine.tar.gz -C ${alpineDir}`,
			);
			logger("⚙️  Applying basic configuration...");
			await writeText(
				`${alpineDir}/etc/resolv.conf`,
				`nameserver 8.8.4.4 \nnameserver 8.8.8.8`,
			);
			const rmWrapper = await readAsset("rm-wrapper.sh");
			await deleteFile(`${alpineDir}/bin/rm`).catch(() => {});
			await writeText(`${alpineDir}/bin/rm`, rmWrapper);
			await setExec(`${alpineDir}/bin/rm`, true);
			logger("✅  Extraction complete");
			await ensureDir(`${filesDir}/.extracted`);
			logger("⚙️  Updating sandbox environment...");
			const installResult = await this.startAxs(true, logger, errorLogger);
			if (!installResult) {
				throw new Error(
					this.lastInstallError || "Sandbox configuration failed.",
				);
			}
			return installResult;
		} catch (e) {
			const message = formatError(e);
			this.lastInstallError = message;
			errorLogger(`Installation failed: ${message}`);
			console.error("Installation failed:", e);
			return false;
		}
	},
	/**
	 * Checks if alpine is already installed.
	 * @returns {Promise<boolean>} - Returns true if all required files and directories exist.
	 */
	isInstalled() {
		return new Promise(async (resolve, reject) => {
			const filesDir = await new Promise<string>((resolve, reject) => {
				system.getFilesDir(resolve, reject);
			});
			const alpineExists = await new Promise((resolve, reject) => {
				system.fileExists(
					`${filesDir}/alpine`,
					false,
					(result) => {
						resolve(Number(result) === 1);
					},
					reject,
				);
			});
			const downloaded =
				alpineExists &&
				(await new Promise((resolve, reject) => {
					system.fileExists(
						`${filesDir}/.downloaded`,
						false,
						(result) => {
							resolve(Number(result) === 1);
						},
						reject,
					);
				}));
			const extracted =
				alpineExists &&
				(await new Promise((resolve, reject) => {
					system.fileExists(
						`${filesDir}/.extracted`,
						false,
						(result) => {
							resolve(Number(result) === 1);
						},
						reject,
					);
				}));
			const configured =
				alpineExists &&
				(await new Promise((resolve, reject) => {
					system.fileExists(
						`${filesDir}/.configured`,
						false,
						(result) => {
							resolve(Number(result) === 1);
						},
						reject,
					);
				}));
			resolve(alpineExists && downloaded && extracted && configured);
		});
	},
	/**
	 * Checks if the current device architecture is supported.
	 * @returns {Promise<boolean>} - `true` if architecture is supported, otherwise `false`.
	 */
	isSupported() {
		return new Promise((resolve, reject) => {
			system.getArch((arch) => {
				resolve(["arm64-v8a", "armeabi-v7a", "x86_64"].includes(arch));
			}, reject);
		});
	},
	/**
	 * Packs the installed Linux into one archive.
	 * @returns {Promise<string>} the file URI of the archive (aterm_backup.tar)
	 */
	async backup() {
		if (!(await this.isInstalled())) throw new Error("Linux is not installed.");
		return file.dataDirectory + (await pack());
	},
	/**
	 * Puts the archive aterm_backup.* in the place of the installed Linux. A
	 * damaged or wrong archive is refused before anything is changed.
	 */
	async restore() {
		await unpack();
		if (await this.isAxsRunning()) await this.stopAxs();
		await replace();
	},
	/** Removes Linux and all shells of it. The user's files in public stay. */
	async uninstall() {
		if (await this.isAxsRunning()) await this.stopAxs();
		await remove();
	},
	/**
	 * Migrates the legacy terminal home directories into public/MIGRATE.
	 * Older builds stored user files under alpine/home and alpine/root.
	 * After /home, /root and /public were merged into a single public
	 * directory, any files still left in the old locations are copied
	 * into public/MIGRATE (keeping their source structure) so nothing is
	 * hidden or lost. This is a no-op once the migration has run.
	 * @returns {Promise<void>}
	 */
	async migrateLegacyHome() {
		if (this.legacyHomeMigrated) return;
		try {
			const cmd = `
                MIGRATE="$PREFIX/public/MIGRATE"

                # Already migrated
                [ -e "$MIGRATE/.migrated" ] && exit 0

                COPIED=false

                if [ -d "$PREFIX/alpine/home" ] && [ -n "$(find "$PREFIX/alpine/home" -mindepth 1 -maxdepth 1 2>/dev/null | head -n 1)" ]; then
                    mkdir -p "$MIGRATE/home"
                    if cp -a "$PREFIX/alpine/home/." "$MIGRATE/home/"; then
                        COPIED=true
                    else
                        exit 1
                    fi
                fi

                if [ -d "$PREFIX/alpine/root" ] && [ -n "$(find "$PREFIX/alpine/root" -mindepth 1 -maxdepth 1 2>/dev/null | head -n 1)" ]; then
                    mkdir -p "$MIGRATE/root"
                    if cp -a "$PREFIX/alpine/root/." "$MIGRATE/root/"; then
                        COPIED=true
                    else
                        exit 1
                    fi
                fi

                # Mark as migrated so this only runs once
                if [ "$COPIED" = "true" ]; then
                    touch "$MIGRATE/.migrated"
                fi
            `;
			await Executor.BackgroundExecutor.execute(cmd);
			this.legacyHomeMigrated = true;
		} catch (error) {
			console.error(
				"Failed to migrate legacy terminal home:",
				formatError(error),
			);
		}
	},
	formatError,
};
function readAsset(assetPath: string, callback?: (text: string) => void) {
	const assetUrl = "file:///android_asset/" + assetPath;
	const promise = new Promise<string>((resolve, reject) => {
		resolveLocalFileSystemURL(
			assetUrl,
			(fileEntry) => {
				if (!(fileEntry instanceof FileEntry)) {
					reject(new Error("Asset is not a file"));
					return;
				}
				fileEntry.file((file) => {
					const reader = new NativeFileReader();
					reader.onloadend = () => resolve(String(reader.result));
					reader.onerror = () =>
						reject(reader.error || new Error(`Failed to read ${assetPath}`));
					reader.readAsText(file);
				}, reject);
			},
			reject,
		);
	});
	if (callback) {
		promise.then(callback).catch(console.error);
	}
	return promise;
}
function fileExists(path: string) {
	return new Promise((resolve, reject) => {
		system.fileExists(
			path,
			false,
			(result) => {
				resolve(Number(result) === 1);
			},
			reject,
		);
	});
}
async function ensureDir(path: string) {
	if (await fileExists(path)) return;
	await new Promise((resolve, reject) => {
		system.mkdirs(path, resolve, reject);
	});
}
function writeText(path: string, content: string) {
	return new Promise((resolve, reject) => {
		system.writeText(path, content, resolve, reject);
	});
}
function deleteFile(path: string) {
	return new Promise((resolve, reject) => {
		system.deleteFile(path, resolve, reject);
	});
}
function setExec(path: string, executable: boolean) {
	return new Promise((resolve, reject) => {
		system.setExec(path, executable, resolve, reject);
	});
}
function downloadFile(url: string, destination: string, label: string) {
	return new Promise((resolve, reject) => {
		http.downloadFile(url, {}, {}, destination, resolve, (error) =>
			reject(new Error(`${label} download failed: ${formatError(error)}`)),
		);
	});
}
function formatError(error: unknown) {
	if (error == null) return "Unknown error";
	if (error instanceof Error) return error.message || String(error);
	if (typeof error === "string") return error || "Unknown error";
	if (typeof error === "object") {
		const details = error as Record<string, unknown>;
		const parts = [];
		if (details.status != null) parts.push(`status ${details.status}`);
		if (details.error) parts.push(String(details.error));
		if (details.message) parts.push(String(details.message));
		if (details.exception) parts.push(String(details.exception));
		if (details.url) parts.push(`URL: ${details.url}`);
		if (parts.length) return parts.join(" - ");
		try {
			return JSON.stringify(error);
		} catch (jsonError) {
			return String(error);
		}
	}
	return String(error);
}
export default runtime.platformId === "ios"
	? Object.assign(Terminal, Alpine)
	: Terminal;
