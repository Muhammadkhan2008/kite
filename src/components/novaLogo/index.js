/**
 * The app's logo mark: a gradient tile with a code chevron and a spark.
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
<linearGradient id="nova-logo-bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#7c5cff"/><stop offset="1" stop-color="#22d3ee"/>
</linearGradient>
</defs>
<rect width="64" height="64" rx="18" fill="url(#nova-logo-bg)"/>
<path d="M15 20l12 12-12 12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M33 44h16" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
<path d="M44 14l2.6 6.4L53 23l-6.4 2.6L44 32l-2.6-6.4L35 23l6.4-2.6z" fill="#fff"/>
</svg>`;
