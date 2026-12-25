/**
 * Writes the short forms that WebViews before 87 do not know in the long way.
 * Without them, what should fill its parent takes the size of its content: the
 * terminal panel became wider than the screen. Kite is laid out from left to
 * right only, so the start is the left.
 */
const SIDES = {
	inset: ["top", "right", "bottom", "left"],
	"inset-inline": ["left", "right"],
	"inset-inline-start": ["left"],
	"inset-inline-end": ["right"],
	"inset-block": ["top", "bottom"],
	"margin-inline": ["margin-left", "margin-right"],
	"margin-block": ["margin-top", "margin-bottom"],
	"padding-inline": ["padding-left", "padding-right"],
	"padding-block": ["padding-top", "padding-bottom"],
};

/** @type {import('postcss').PluginCreator} */
module.exports = () => ({
	postcssPlugin: "longhands",
	Declaration(decl, { list }) {
		const sides = SIDES[decl.prop.toLowerCase()];
		if (!sides) return;
		const [first, second = first, third = first, fourth = second] = list.space(
			decl.value,
		);
		const values = [first, second, third, fourth];
		decl.replaceWith(
			...sides.map((prop, at) => decl.clone({ prop, value: values[at] })),
		);
	},
});

module.exports.postcss = true;
