/**
 * The app's logo mark: a graphite tile with a prompt chevron and a block cursor.
 * @param {{size?: number}} props
 */
export default function NovaLogo({ size = 56 } = {}) {
	const $logo = <span className="nova-logo"></span>;
	$logo.style.width = `${size}px`;
	$logo.style.height = `${size}px`;
	$logo.innerHTML = SVG;
	return $logo;
}

const SVG = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
<linearGradient id="nova-logo-bg" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#232326"/><stop offset="1" stop-color="#111113"/>
</linearGradient>
</defs>
<rect width="64" height="64" rx="15" fill="url(#nova-logo-bg)"/>
<rect x="0.75" y="0.75" width="62.5" height="62.5" rx="14.25" fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="1.5"/>
<path d="M17 21l11 11-11 11" fill="none" stroke="#fafafa" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="34" y="21" width="12" height="22" rx="2.5" fill="#fb923c"/>
</svg>`;
