export default class Rgb {
	r = 0;
	g = 0;
	b = 0;
	a = 1;

	constructor(r, g, b, a = 1) {
		this.r = r;
		this.g = g;
		this.b = b;
		this.a = a;
	}

	/**
	 * Get the color as seen under a black mask
	 * @param {number} opacity Opacity of the mask, from 0 to 1
	 */
	dim(opacity) {
		const [r, g, b] = [this.r, this.g, this.b].map((value) =>
			Math.round(value * (1 - opacity)),
		);
		return new Rgb(r, g, b, this.a);
	}

	/**
	 * Get the color as a string
	 * @param {boolean} alpha Whether to include alpha channel
	 * @returns
	 */
	toString(alpha) {
		const rgb = () => `rgb(${this.r}, ${this.g}, ${this.b})`;
		const rgba = () => `rgba(${this.r}, ${this.g}, ${this.b}, ${this.a})`;
		if (alpha === undefined) {
			return this.a === 1 ? rgb() : rgba();
		}
		return alpha ? rgba() : rgb();
	}
}
