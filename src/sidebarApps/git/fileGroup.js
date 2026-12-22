const WORDS = {
	M: "changed",
	A: "new, staged",
	D: "deleted",
	R: "renamed",
	T: "type changed",
	U: "conflict",
	"?": "new",
};
/** More rows than this make the sidebar slow on a phone. */
const MAX_ROWS = 300;

/**
 * A titled list of files. Each action works on one file from its row, or on
 * all of them from the title.
 * @param {string} title
 * @param {import("git/status").GitFile[]} files
 * @param {Array<[string, string, (files: object[]) => unknown]>} actions
 * icon, words, what to do
 * @param {(file: object) => void} [onOpen]
 * @returns {HTMLElement|null}
 */
export default function fileGroup(title, files, actions, onOpen) {
	if (!files.length) return null;
	return (
		<section className="sc-group">
			<div className="sc-group-head">
				<span>{title}</span>
				<span className="sc-count">{files.length}</span>
				{buttons(actions, files, "all")}
			</div>
			{files.slice(0, MAX_ROWS).map(row)}
			{files.length > MAX_ROWS && (
				<p className="sc-note">
					{files.length - MAX_ROWS} more files are not listed. The buttons above
					work on all of them.
				</p>
			)}
		</section>
	);

	function row(file) {
		const parts = file.path.split("/");
		const name = parts.pop();
		const label = `${file.path}, ${WORDS[file.letter]}`;
		return (
			<div className="sc-file">
				<button
					type="button"
					className="sc-open"
					title={file.from ? `${file.from} → ${file.path}` : file.path}
					aria-label={label}
					onclick={() => onOpen?.(file)}
				>
					<span className="sc-letter" data-letter={file.letter}>
						{file.letter === "?" ? "N" : file.letter}
					</span>
					<span className="sc-name">{name}</span>
					<span className="sc-dir">{parts.join("/")}</span>
				</button>
				{buttons(actions, [file], name)}
			</div>
		);
	}
}

function buttons(actions, files, what) {
	return actions.map(([icon, words, run]) => (
		<button
			type="button"
			className={`icon ${icon}`}
			title={`${words}: ${what}`}
			aria-label={`${words}: ${what}`}
			onclick={() => run(files)}
		></button>
	));
}
