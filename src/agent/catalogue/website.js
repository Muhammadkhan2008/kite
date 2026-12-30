import {
	flag,
	maybe,
	name,
	num,
	path,
	paths,
	raw,
	sh,
	text,
	tool,
} from "./kit";

const PY = { needs: "python3" };
const READ = { ...PY, reads: true };
const SITE = path("Folder of the site", ".");

export default [
	tool(
		"html_check",
		"Mistakes in HTML files: tags left open, pictures without alt, no title, no viewport, the same id twice",
		{ files: paths("HTML files") },
		({ files }) => sh`python3 -I -c ${HTML} ${files}`,
		{ ...READ, words: "validate accessibility seo lint" },
	),
	tool(
		"site_links_check",
		"Links and files that a site names but does not have",
		{ site: SITE },
		({ site }) => sh`python3 -I -c ${LINKS} ${site}`,
		{ ...READ, words: "broken images 404" },
	),
	tool(
		"site_pages",
		"Title, description and size of each page",
		{ site: SITE },
		({ site }) => sh`python3 -I -c ${PAGES} ${site}`,
		{ ...READ, words: "seo meta" },
	),
	tool(
		"sitemap_make",
		"sitemap.xml and robots.txt from the pages of a site",
		{ site: SITE, address: name("Its address, like https://shop.com") },
		({ site, address }) =>
			sh`cd ${site} && { echo '<?xml version="1.0" encoding="UTF-8"?>'; echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'; find . -name '*.html' -not -path './node_modules/*' | sort | sed -e 's#^\./##' -e 's#index\.html$##' -e 's/&/\&amp;/g' | while IFS= read -r p; do printf '  <url><loc>%s/%s</loc></url>\n' ${address.replace(/\/+$/, "")} "$p"; done; echo '</urlset>'; } > sitemap.xml && printf 'User-agent: *\nAllow: /\nSitemap: %s/sitemap.xml\n' ${address.replace(/\/+$/, "")} > robots.txt && cat sitemap.xml robots.txt`,
		{ words: "seo google" },
	),
	tool(
		"css_unused",
		"Classes in CSS files that no page or code uses",
		{ site: SITE },
		({ site }) => sh`python3 -I -c ${CSS} ${site}`,
		{ ...READ, words: "clean style" },
	),
	tool(
		"colors_contrast",
		"Whether text can be read on its background (WCAG)",
		{
			text: name("Colour of the text, like #334155"),
			background: name("Colour behind it, like #ffffff"),
		},
		(args) => sh`python3 -I -c ${CONTRAST} ${args.text} ${args.background}`,
		{ ...READ, words: "accessibility color" },
	),
	tool(
		"colors_used",
		"Colours of a site by how often they are used",
		{ site: SITE },
		({ site }) =>
			sh`grep -rhoiE --include='*.css' --include='*.html' --include='*.jsx' --include='*.tsx' --include='*.scss' --exclude-dir=node_modules ${"#[0-9a-f]{8}\\b|#[0-9a-f]{6}\\b|#[0-9a-f]{3}\\b"} ${site} | tr A-F a-f | sort | uniq -c | sort -rn | head -n 50`,
		{ reads: true, words: "palette design" },
	),
	tool(
		"site_serve",
		"Show a built site once, to test it: starts a server, asks for a page and stops",
		{ site: SITE, page: name("Page", "/"), port: num("Free port", 8791) },
		({ site, page, port }) =>
			sh`python3 -m http.server ${port} --bind 127.0.0.1 --directory ${site} >/dev/null 2>&1 & p=$!; sleep 1; curl -sS -i -m 10 ${`http://127.0.0.1:${port}/${page.replace(/^\/+/, "")}`} | head -c 6000; kill $p`,
		{ ...PY, words: "http" },
	),
	tool(
		"lighthouse_check",
		"Speed, accessibility and SEO of a page, measured by Lighthouse in Chrome",
		{
			url: name("Address of the page"),
			desktop: maybe(flag("As a computer, not a phone")),
		},
		({ url, desktop }) =>
			sh`npx --yes lighthouse ${url} --quiet --output=json --output-path=stdout ${raw(desktop ? "--preset=desktop" : "")} --chrome-flags="--headless=new --no-sandbox" | jq -r '(.categories[] | "\(.title): \(.score * 100 | round)"), (.audits[] | select(.score != null and .score < 0.9 and .details.type != "debugdata") | "- \(.title)")' | head -n 60`,
		{ on: "vm", needs: "npx", timeout: 300, words: "performance speed seo" },
	),
	tool(
		"license_make",
		"The text of the MIT licence as LICENSE",
		{ owner: text("Who owns the work") },
		({
			owner,
		}) => sh`[ ! -e LICENSE ] || { echo "LICENSE is there already"; exit 1; }; printf '%s\n' "MIT License

Copyright (c) $(date +%Y) "${owner} ${MIT} > LICENSE && head -n 3 LICENSE`,
		{ words: "open source" },
	),
	tool(
		"gitignore_make",
		"A .gitignore that fits what is in the project",
		{},
		() =>
			sh`[ ! -e .gitignore ] || { echo ".gitignore is there already"; exit 1; }; { printf '%s\n' .env '.env.*' '!.env.example' .DS_Store '*.log'; [ -e package.json ] && printf '%s\n' node_modules/ dist/ build/ .next/ coverage/; ls ./*.py requirements.txt pyproject.toml >/dev/null 2>&1 && printf '%s\n' __pycache__/ .venv/ '*.pyc'; ls ./*.gradle ./*.gradle.kts >/dev/null 2>&1 && printf '%s\n' .gradle/ local.properties '*.jks'; [ -e go.mod ] && echo bin/; [ -e Cargo.toml ] && echo target/; true; } > .gitignore && cat .gitignore`,
		{ words: "git" },
	),
];

const WALK = `import os, re, sys, html.parser, urllib.parse as u
def pages(top):
    for folder, inner, names in os.walk(top):
        inner[:] = [d for d in inner if d not in {"node_modules", ".git", ".venv"}]
        for n in sorted(names): yield os.path.join(folder, n)
def read(f): return open(f, encoding="utf-8", errors="replace").read()
`;

const HTML = `${WALK}VOID = {"area","base","br","col","embed","hr","img","input","link","meta","source","track","wbr"}
LOOSE = {"p","li","td","tr","th","dt","dd","option","thead","tbody","tfoot","html","body","head"}
class P(html.parser.HTMLParser):
    def __init__(s): super().__init__(); s.open = []; s.bad = []; s.seen = set(); s.ids = set()
    def handle_starttag(s, tag, attrs):
        a = dict(attrs); line = s.getpos()[0]; s.seen.add(tag)
        if tag == "meta" and a.get("name") == "viewport": s.seen.add("viewport")
        if tag == "html" and not a.get("lang"): s.bad.append((line, "<html> without lang"))
        if tag == "img" and "alt" not in a: s.bad.append((line, "<img> without alt"))
        if a.get("id") in s.ids: s.bad.append((line, "id used twice: " + a["id"]))
        if a.get("id"): s.ids.add(a["id"])
        if tag not in VOID: s.open.append((tag, line))
    def handle_startendtag(s, tag, attrs):
        n = len(s.open); s.handle_starttag(tag, attrs); del s.open[n:]
    def handle_endtag(s, tag):
        if tag in VOID: return
        if tag not in [t for t, _ in s.open]: s.bad.append((s.getpos()[0], "</%s> closes nothing" % tag)); return
        while True:
            t, line = s.open.pop()
            if t == tag: break
            if t not in LOOSE: s.bad.append((line, "<%s> is never closed" % t))
total = 0
for f in sys.argv[1:]:
    p = P(); p.feed(read(f)); p.close()
    p.bad += [(line, "<%s> is never closed" % t) for t, line in p.open if t not in LOOSE]
    if "html" in p.seen:
        for need in ("title", "viewport"):
            if need not in p.seen: p.bad.append((1, "no " + need))
    total += len(p.bad)
    for line, what in sorted(p.bad): print("%s:%d %s" % (f, line, what))
print("Mistakes:", total)`;

const LINKS = `${WALK}top = sys.argv[1]; bad = 0
for f in pages(top):
    if not f.endswith((".html", ".css")): continue
    t = read(f)
    for a in re.findall(r'(?:href|src)=["\\']([^"\\']+)', t) if f.endswith(".html") else re.findall(r'url\\(["\\']?([^"\\')]+)', t):
        p = u.unquote(a.split("#")[0].split("?")[0])
        if not p or re.match(r"[a-z][a-z0-9+.-]*:|//", p, re.I) or "{" in p: continue
        real = os.path.join(top, p.lstrip("/")) if p.startswith("/") else os.path.join(os.path.dirname(f), p)
        if not any(os.path.exists(x) for x in (real, real + ".html")): bad += 1; print(f, "->", a)
print("Missing:", bad)`;

const PAGES = `${WALK}for f in pages(sys.argv[1]):
    if not f.endswith(".html"): continue
    t = read(f)
    title = re.search(r"<title[^>]*>(.*?)</title>", t, re.S | re.I)
    about = re.search(r'<meta[^>]+name=["\\']description["\\'][^>]+content=["\\']([^"\\']*)', t, re.I)
    print("%s  %d bytes\\n  title: %s\\n  description: %s" % (f, len(t), title.group(1).strip() if title else "MISSING", about.group(1) if about else "MISSING"))`;

const CSS = `${WALK}css, rest = {}, []
for f in pages(sys.argv[1]):
    if f.endswith((".css", ".scss")):
        for c in re.findall(r"\\.(-?[A-Za-z_][\\w-]*)", re.sub(r"/\\*.*?\\*/|\\{[^{}]*\\}", "", read(f), flags=re.S)): css.setdefault(c, f)
    elif f.endswith((".html", ".js", ".jsx", ".ts", ".tsx", ".vue", ".svelte", ".php", ".py")): rest.append(read(f))
words = set(re.findall(r"[\\w-]+", " ".join(rest)))
for c, f in sorted(css.items()):
    if c not in words: print("." + c, f)`;

const CONTRAST = `import sys
def light(c):
    c = c.lstrip("#"); c = "".join(x * 2 for x in c) if len(c) == 3 else c[:6]
    v = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    r, g, b = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
a, b = sorted(map(light, sys.argv[1:3]), reverse=True)
r = (a + 0.05) / (b + 0.05)
print("%.2f:1" % r, "good for all text" if r >= 4.5 else "only for big text" if r >= 3 else "too weak")`;

const MIT = `
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
