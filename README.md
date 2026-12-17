# IELTS Coach

A free, offline-first IELTS study PWA. Python 3.12 builds the whole deployable site
into `site/`; GitHub Actions deploys it to GitHub Pages. The owner works only from an
Android phone and never touches a terminal.

## Repository layout

```
app/          static app shell (index.html, styles.css, app.js, sw.js, manifest, fonts)
data/         source metadata (sources.json drives the in-app Sources page and link checks)
build.py      builds site/ (copies app/, generates icons, renders sources.html, build-info.json)
tests/        unittest suite for the build (python -m unittest discover -s tests)
scripts/      check_links.py (warn-only link check used by CI)
.github/      workflows: ci.yml (tests + build + link check), deploy.yml (GitHub Pages)
licenses/     licence texts of shipped fonts (OFL 1.1)
ATTRIBUTION.md every data source, version and licence
```

## Build and test

```bash
python build.py          # writes site/
pip install pytest playwright
playwright install --with-deps chromium
pytest                   # unit tests + tests/e2e (Playwright, mobile viewport)
python scripts/screenshots.py site docs/screenshots
```

No runtime third-party dependencies; Python 3.12 standard library for the build.
pytest and Playwright are test-only dependencies.

`PROGRESS.md` tracks done / in progress / next / open questions and is updated with
every commit.

## Phases

One pull request per phase against `main`:

1. Repo structure, PWA shell, CI, deploy, tests. ← current
2. Vocabulary with WordNet, NGSL, NAWL.
3. Dictation and grammar.
4. Writing and speaking.
5. Reading, progress, final audit (offline, accessibility, licences).

## Deploy

`deploy.yml` builds the site and deploys to GitHub Pages on pushes to `main`.
Repository setting: Settings > Pages > Source = GitHub Actions.
