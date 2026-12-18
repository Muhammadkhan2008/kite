import { activeView, insertAtCursor } from "builtins/editorUtils";
import select from "dialogs/select";

const SNIPPETS = {
	"HTML5 boilerplate": `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>Document</title>
	<link rel="stylesheet" href="style.css">
</head>
<body>

	<script src="main.js"></script>
</body>
</html>
`,
	"React component": `import { useState } from "react";

export default function Component() {
	const [value, setValue] = useState(null);

	return <div>{value}</div>;
}
`,
	"Express server": `const express = require("express");
const app = express();
app.use(express.json());

app.get("/", (req, res) => res.json({ ok: true }));

app.listen(3000, () => console.log("http://localhost:3000"));
`,
	"Python script": `#!/usr/bin/env python3
import argparse


def main() -> None:
    parser = argparse.ArgumentParser()
    args = parser.parse_args()


if __name__ == "__main__":
    main()
`,
	"Flask app": `from flask import Flask, jsonify

app = Flask(__name__)


@app.get("/")
def index():
    return jsonify(ok=True)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
`,
	"CSS reset": `*, *::before, *::after { box-sizing: border-box; }
* { margin: 0; }
body { line-height: 1.5; -webkit-font-smoothing: antialiased; }
img, picture, video, canvas, svg { display: block; max-width: 100%; }
input, button, textarea, select { font: inherit; }
`,
	"Fetch JSON": `async function getJson(url) {
	const response = await fetch(url);
	if (!response.ok) throw new Error(\`HTTP \${response.status}\`);
	return response.json();
}
`,
	"Bash script": `#!/usr/bin/env bash
set -euo pipefail

main() {
  echo "Hello"
}

main "$@"
`,
	"C program": `#include <stdio.h>

int main(void) {
    printf("Hello, world!\\n");
    return 0;
}
`,
	"Dockerfile (Node)": `FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
CMD ["node", "index.js"]
`,
	".gitignore (web)": `node_modules/
dist/
build/
.env
.DS_Store
*.log
`,
	"README template": `# Project name

Short description.

## Getting started

\`\`\`bash
npm install
npm run dev
\`\`\`

## License

MIT
`,
};

export const snippetLibrary = {
	id: "snippets",
	name: "Snippet Library",
	description:
		"12 ready-made templates: HTML, React, Express, Flask, Bash, C, Docker and more.",
	icon: "document-code",
	category: "Productivity",
	activate(ctx) {
		ctx.addCommand({
			name: "insert-snippet",
			description: "Insert snippet",
			requiresView: false,
			async exec() {
				const view = activeView();
				if (!view) return;
				const name = await select("Snippets", Object.keys(SNIPPETS));
				if (name) insertAtCursor(view, SNIPPETS[name]);
			},
		});
	},
};
