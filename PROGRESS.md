# PROGRESS

## Done
- Phase 1 merged to main and deployed: the site is live on GitHub Pages (Pages source = GitHub Actions, enabled by the owner), CI green (`ci`, `deploy` workflows).
- Android wrapper (PR #2, merged): WebView shell + `apk.yml` building a debug APK as a workflow artifact.
- APK direct download: `apk/app-debug.apk` is committed and copied into `site/` by `build.py`, so the deployed site serves it at `app-debug.apk`; the in-app install guide links to it. Secrets scan now skips binary files.
- Fixed during Phase 1: IndexedDB migration now reads `event.oldVersion` (this Chromium build leaves `request.oldVersion` undefined); skill colours moved from inline `style` attributes to `data-skill` CSS rules so the strict CSP (no `unsafe-inline`) holds.
- Tests green locally: 15 unit + 3 Playwright e2e (RTL shell and navigation, offline reload with service worker, backup/restore round-trip across contexts).

## In progress
- APK direct download PR: shipping the debug APK through the site (`site/app-debug.apk`); waiting for the owner to merge, then `deploy` publishes it.

## Next step
- Wait for the owner's "merge"; then start Phase 2 (vocabulary with WordNet, NGSL, NAWL): fetch and licence-verify sources, build JSON shards by first letter, vocabulary cards with senses, synonyms/antonyms, manual add, spelling/cloze practice.

## Open questions
- None blocking. GitHub Pages source must be switched to "GitHub Actions" after the first merge.
