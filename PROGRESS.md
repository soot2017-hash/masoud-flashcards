# PROGRESS

## Done
- Phase 1 (merged): repo structure, `build.py` (stdlib only) writing `site/`, PWA shell (Persian RTL, light/dark, bottom nav, empty states), IndexedDB with schema-versioned migrations, JSON export/import with validation and confirmation, persistent-storage request, weekly backup reminder, self-hosted Vazirmatn + Source Serif 4 (OFL 1.1), strict CSP, service worker with user-initiated update flow, warn-only link check, pytest + Playwright e2e, mobile screenshots, `ci.yml` + `deploy.yml`.
- Android wrapper (merged): WebView shell + `apk.yml` debug-APK artifact; APK also served from the site at `app-debug.apk` with an in-app download link.
- Phase 2 (PR open): vocabulary pipeline and UI. `scripts/build_vocab.py` fetches Open English WordNet 2025 (JSON edition, CC BY 4.0, verified) plus NGSL 1.2 and NAWL 1.2 teaching lists (official site; Creative Commons — exact variant needs human confirmation), processes them into 26 per-letter shards (110k words, largest 4.3 MB, gzipped on the wire) cached in `data/cache/`, and writes `site/data/wordlists.json` (2,809 NGSL + 959 NAWL headwords) for the phase-4 profiler.
- Vocabulary UI: search + "start from any word", WordNet card with senses grouped by part of speech, per-sense definitions/examples/synonyms/antonyms (synonyms and antonyms limited to known WordNet words so chips are tappable), word family with "+ کارت" buttons, Google Translate link (no Persian on cards), active recall (meaning hidden until revealed), spelling practice, cloze from examples, add-card with duplicate warning, per-day card browsing, review counter that only counts touched reviews, manual add for words missing from WordNet, note editing. IndexedDB v2 migration adds the `cards` store; shards are cached offline by the service worker at runtime.

## In progress
- Phase 2 pull request in review (unit 24 + e2e 6 green locally; CI on the PR).

## Next step
- After merge: Phase 3 (dictation and grammar) — Web Speech API dictation with speed control and word-by-word diff, numbers/dates drills, 30+ grammar topics with schema-checked questions, mistake notebook groundwork.

## Open questions
- NGSL/NAWL exact Creative Commons variant (site says "free under Creative Commons" without naming it; spec says CC BY-SA 4.0) — needs human confirmation before phase 4's profiler ships full lists.
- "Correct preposition in bold" on cards: WordNet has no structured preposition data and Longman/Oxford may not be scraped; needs a licensed source or manual curation in a later phase.
