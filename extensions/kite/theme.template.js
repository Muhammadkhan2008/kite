// Kite editor theme. Built from extensions/kite/themes.json by
// dev/scripts/packExtensions.js, which fills in the plugin id and colors.
(() => {
	const plugin = __PLUGIN__;
	const theme = __THEME__;
	const c = theme.c;
	let editorThemes = null;
	let registered = false;

	function build() {
		const { cm, createTheme, createHighlightStyle } = editorThemes;
		const t = cm.tags;
		const highlight = createHighlightStyle([
			{ tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword, t.moduleKeyword], color: c.keyword },
			{ tag: [t.atom, t.bool, t.constant(t.name), t.standard(t.name), t.special(t.variableName)], color: c.number },
			{ tag: [t.name, t.propertyName, t.variableName, t.labelName, t.definition(t.name)], color: c.variable },
			{ tag: [t.function(t.variableName), t.function(t.propertyName)], color: c.function },
			{ tag: [t.typeName, t.className, t.namespace, t.annotation, t.self], color: c.type },
			{ tag: [t.tagName, t.angleBracket], color: c.tag },
			{ tag: [t.attributeName], color: c.function },
			{ tag: [t.number], color: c.number },
			{ tag: [t.string, t.special(t.string), t.inserted, t.regexp], color: c.string },
			{ tag: [t.operator, t.punctuation, t.separator, t.escape, t.url], color: c.operator },
			{ tag: [t.comment, t.meta], color: c.comment, fontStyle: "italic" },
			{ tag: t.heading, color: c.heading, fontWeight: "bold" },
			{ tag: t.strong, fontWeight: "bold" },
			{ tag: t.emphasis, fontStyle: "italic" },
			{ tag: t.link, color: c.function, textDecoration: "underline" },
			{ tag: t.invalid, color: c.invalid },
		]);
		return createTheme({
			dark: theme.dark,
			styles: {
				"&": { color: c.foreground, backgroundColor: c.background },
				".cm-content": { caretColor: c.cursor },
				".cm-cursor, .cm-dropCursor": { borderLeftColor: c.cursor },
				"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
					{ backgroundColor: c.selection },
				".cm-activeLine": { backgroundColor: c.activeLine },
				".cm-selectionMatch": { backgroundColor: c.selection },
				".cm-gutters": { backgroundColor: c.background, color: c.lineNumber, border: "none" },
				".cm-activeLineGutter": { backgroundColor: c.activeLine },
				".cm-lineNumbers .cm-activeLineGutter": { color: c.lineNumberActive },
				"&.cm-focused .cm-matchingBracket": { backgroundColor: c.selection, outline: "none" },
				".cm-panels": { backgroundColor: c.panel, color: c.foreground },
				".cm-panels.cm-panels-top": { borderBottom: `1px solid ${c.border}` },
				".cm-panels.cm-panels-bottom": { borderTop: `1px solid ${c.border}` },
				".cm-searchMatch": { backgroundColor: c.panel, outline: `1px solid ${c.border}` },
				".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: c.selection },
				".cm-foldPlaceholder": { backgroundColor: "transparent", border: "none", color: c.comment },
				".cm-tooltip": { border: `1px solid ${c.border}`, backgroundColor: c.panel, color: c.foreground },
				".cm-tooltip-autocomplete > ul > li[aria-selected]": { background: c.selection, color: c.foreground },
			},
			highlightStyle: highlight,
		});
	}

	if (!window.acode) return;
	acode.setPluginInit(plugin.id, () => {
		editorThemes = acode.require("editorThemes");
		registered = editorThemes.register({
			id: theme.id,
			caption: theme.name,
			dark: theme.dark,
			getExtension: build,
			config: { ...c, name: theme.id, dark: theme.dark },
		});
	});
	acode.setPluginUnmount(plugin.id, () => {
		if (registered) editorThemes.unregister(theme.id);
		registered = false;
	});
})();
