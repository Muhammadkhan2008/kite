# Contributing to Kite

## Setup

```bash
git clone https://github.com/Muhammadkhan2008/Codenova.git kite
cd kite
npm ci
```

You need Node.js 20+, JDK 21 and the Android SDK (`ANDROID_HOME`).

## Common commands

| Command | What it does |
| --- | --- |
| `npm run build -- dev apk` | Debug APK |
| `npm run build -- prod apk` | Release APK (not minified) |
| `npx vitest run` | Unit tests |
| `npx biome check src tests` | Lint and format check |
| `npx tsc --noEmit` | Type check |

## Code style

Read `AGENTS.md` before you change code. In short: tabs, double quotes,
no `_`-prefixed names, helper functions at the bottom of a file, files of
about 200 lines, and imports ordered styles, packages, `src` root, relative.

## Extensions

The extension store reads `extensions/registry.json`. See
`extensions/README.md` for the entry format.

## Upstream

Kite is based on Acode (MIT). The original contributing guide is kept in
`docs/upstream-acode-CONTRIBUTING.md`.
