# Kite extension store

`registry.json` is the list the **Extensions** panel shows under *Store*. The app
downloads it from the `main` branch of this repository, so adding an entry here
publishes it to every user. A copy is bundled with the app for offline use.

## Add an extension

Add an object to `extensions`:

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | The `id` from the extension's `plugin.json`. |
| `name` | yes | Name shown in the store. |
| `description` | yes | One sentence. |
| `version` | yes | Latest version. Installed extensions with a lower version get an update notice. |
| `repository` | yes | GitHub `owner/repo`. |
| `download` | no | Direct link to the extension `.zip`. When missing, the app takes the first `.zip` asset of the repository's latest release. |
| `icon` | no | Link to a square PNG. |
| `author`, `category`, `license` | no | Shown in the store. |

The `.zip` must contain `plugin.json` and the main script at its root.

## Kite's own extensions

`kite/` holds the themes and tools made for Kite. They are packed into
`dist/` and shipped inside the app, so they install offline:

```bash
node dev/scripts/packExtensions.js
```

Their registry entries use `bundled:<file>` for `download` and `icon`.
Themes are generated from `kite/themes.json` with `kite/theme.template.js`;
tools live in `kite/tools/` and are listed in `kite/tools/tools.json`.

Extensions in the store must target the CodeMirror 6 editor API
(`acode.require("editorThemes")`, `acode.addCommand`, ...). Plugins written for the
old Ace editor (`ace.define`, `ace.require`) do not work and are not listed.

Anyone can also install an extension that is not listed: **Extensions → + → GitHub or link**,
then paste `owner/repo`, a GitHub URL or a link to a `.zip`.
