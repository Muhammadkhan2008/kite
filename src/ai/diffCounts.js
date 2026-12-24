/** "+12" and "−3" of an edit; what is 0 is left out. */
export default function diffCounts({ added = 0, removed = 0 }) {
	return [
		added > 0 && <span className="ai-diff-count add">+{added}</span>,
		removed > 0 && <span className="ai-diff-count del">−{removed}</span>,
	].filter(Boolean);
}
