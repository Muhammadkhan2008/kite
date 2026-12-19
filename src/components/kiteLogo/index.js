/**
 * The Kite mark: a kite in coral and cream on a slate tile.
 * @param {{size?: number}} props
 */
export default function KiteLogo({ size = 56 } = {}) {
	const $logo = <span className="kite-logo"></span>;
	$logo.style.width = `${size}px`;
	$logo.style.height = `${size}px`;
	$logo.innerHTML = SVG;
	return $logo;
}

const SVG = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
    <linearGradient id="kite-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3B4458"/>
      <stop offset="1" stop-color="#2A3141"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="15" fill="url(#kite-bg)"/>
  <g transform="rotate(-18 31 28)">
    <path d="M31 6 L14 24 L31 24 Z" fill="#FF7A5C"/>
    <path d="M31 6 L48 24 L31 24 Z" fill="#FFAE96"/>
    <path d="M14 24 L31 48 L31 24 Z" fill="#F5EEE4"/>
    <path d="M48 24 L31 48 L31 24 Z" fill="#D6CBBD"/>
  </g>
  <path d="M37.2 47 C 38.4 52, 45 51, 45.5 55.5 S 50 60.5, 53 58.5" fill="none" stroke="#F5EEE4" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M43.6 51.2 l2.6 -1.6 l-0.2 3.2 z M48.6 57.4 l2.8 -1.2 l-0.6 3.1 z" fill="#FF7A5C"/>
</svg>`;
