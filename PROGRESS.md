# PROGRESS

## Done
- Phase 1 (PR #1, in review): repo structure, `build.py` (stdlib only) writing `site/`, PWA shell (Persian RTL, light/dark, bottom nav, empty states), IndexedDB v1 with schema-versioned migrations, JSON export/import with validation and confirmation, persistent-storage request, weekly backup reminder, self-hosted Vazirmatn + Source Serif 4 (OFL 1.1), strict CSP on every page, service worker with user-initiated update flow, warn-only link check, mobile screenshots (light/dark), `ci.yml` (pytest + build + link check + Playwright e2e) and `deploy.yml` per spec.
- Fixed during Phase 1: IndexedDB migration now reads `event.oldVersion` (this Chromium build leaves `request.oldVersion` undefined); skill colours moved from inline `style` attributes to `data-skill` CSS rules so the strict CSP (no `unsafe-inline`) holds.
- Tests green locally: 15 unit + 3 Playwright e2e (RTL shell and navigation, offline reload with service worker, backup/restore round-trip across contexts).

## In progress
- Waiting for CI on PR #1 after applying the updated build specification.

## Next step
- Wait for the owner's "merge"; then start Phase 2 (vocabulary with WordNet, NGSL, NAWL): fetch and licence-verify sources, build JSON shards by first letter, vocabulary cards with senses, synonyms/antonyms, manual add, spelling/cloze practice.

## Open questions
- None blocking. GitHub Pages source must be switched to "GitHub Actions" after the first merge.
