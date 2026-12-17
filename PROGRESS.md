# PROGRESS

## Done
- Phase 1 (merged): repo structure, `build.py` (stdlib only) writing `site/`, PWA shell (Persian RTL, light/dark, bottom nav, empty states), IndexedDB with schema-versioned migrations, JSON export/import with validation and confirmation, persistent-storage request, weekly backup reminder, self-hosted Vazirmatn + Source Serif 4 (OFL 1.1), strict CSP, service worker with user-initiated update flow, warn-only link check, pytest + Playwright e2e, mobile screenshots, `ci.yml` + `deploy.yml`.
- Android wrapper (merged): WebView shell + `apk.yml` debug-APK artifact; APK also served from the site at `app-debug.apk` with an in-app download link.
- Phase 2 (merged): vocabulary pipeline and UI. `scripts/build_vocab.py` fetches Open English WordNet 2025 (JSON edition, CC BY 4.0, verified) plus NGSL 1.2 and NAWL 1.2 teaching lists (official site; Creative Commons — exact variant needs human confirmation), processes them into 26 per-letter shards (110k words, largest 4.3 MB, gzipped on the wire) cached in `data/cache/`, and writes `site/data/wordlists.json` (2,809 NGSL + 959 NAWL headwords) for the phase-4 profiler.
- Vocabulary UI (merged): search + "start from any word", WordNet card with senses grouped by part of speech, per-sense definitions/examples/synonyms/antonyms (synonyms and antonyms limited to known WordNet words so chips are tappable), word family with "+ کارت" buttons, Google Translate link (no Persian on cards), active recall (meaning hidden until revealed), spelling practice, cloze from examples, add-card with duplicate warning, per-day card browsing, review counter that only counts touched reviews, manual add for words missing from WordNet, note editing. IndexedDB v2 migration adds the `cards` store; shards are cached offline by the service worker at runtime.
- Service worker update fix (merged): cache-first serving with an unchanged cache name kept old deployments alive on phones; app code and JSON are now network-first with cache fallback, fonts/icons stay cache-first, and the new worker takes over immediately (`ielts-coach-v3`).
- Phase 3 (PR open): grammar and dictation. `data/grammar-1.json` holds 30 original topics (tense contrasts, articles, quantifiers, modals, conditionals, passive, reported speech, relatives, gerund/infinitive, wishes, used to, causative, phrasal verbs, question tags, too/enough, so/such, linking words, future continuous/perfect, past modals of regret, prepositions, although/despite), each with a rule, three examples and 8 explained MCQs, marked "needs human review". `build.py` copies the file into `site/data/` and the service worker precaches it. Grammar screen: topic list, per-topic quiz with shuffled options and instant explanations, and a mistakes review quiz.
- Phase 3 dictation: Web Speech API playback (en-GB) with a rate slider and repeat button, drills for numbers, dates, letter-by-letter names and short sentences, word-by-word diff with correct/missing marking, and a no-speech fallback that reveals the text after the first play attempt. IndexedDB v3 migration adds the `mistakes` store; a mistake leaves the review list after two correct answers on different days.

## In progress
- Phase 3 pull request in review (unit 32 + e2e 11 green locally; CI on the PR).

## Next step
- After merge: Phase 4 (reading and text profiler) — level tags from the shipped NGSL/NAWL headword lists.

## Open questions
- NGSL/NAWL exact Creative Commons variant (site says "free under Creative Commons" without naming it; spec says CC BY-SA 4.0) — needs human confirmation before phase 4's profiler ships full lists.
- Grammar content is original and marked "needs human review"; a native/C2 review pass is wanted before it is treated as authoritative.
- "Correct preposition in bold" on cards: WordNet has no structured preposition data and Longman/Oxford may not be scraped; needs a licensed source or manual curation in a later phase.
