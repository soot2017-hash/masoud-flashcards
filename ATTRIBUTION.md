# Attribution

Every source used by IELTS Coach, with version and licence. Each entry was checked
against the source's own site or repository before being used.

| Source | Version | Used for | Licence | Status |
|---|---|---|---|---|
| [Open English WordNet 2025](https://en-word.net/downloads) | 2025 edition (`english-wordnet-2025-json.zip`) | definitions, per-sense synonyms/antonyms, word family, pronunciations | CC BY 4.0 | verified (licence stated on en-word.net/downloads); fetched at build time, processed into per-letter JSON shards in `site/data/vocab/` |
| [NGSL 1.2](https://www.newgeneralservicelist.com/new-general-service-list) | 1.2 (`NGSL_12_lemmatized_for_teaching.csv`, 2,809 headwords) | frequency levels, word-family inflections | Creative Commons — the official site states the lists are "free under Creative Commons"; the exact variant (CC BY-SA 4.0 per the build spec) needs human confirmation | used for level tags only |
| [NAWL 1.2](https://www.newgeneralservicelist.com/new-academic-word-list) | 1.2 (`NAWL_12_lemmatized_for_teaching.csv`, 959 headwords) | academic word levels | same as NGSL | used for level tags only |
| [Tatoeba](https://tatoeba.org/) | current extracts | example sentences, cloze (text only) | CC BY 2.0 FR or CC0, per sentence | planned (later phase); audio is NOT used |
| Original content (this repo) | — | grammar topics, quiz questions and explanations, dictation sentences, writing prompts, speaking question banks | all rights reserved by the project owner | phase 3 and 4; marked "needs human review" in `data/grammar-1.json`, `data/writing-1.json` and `data/speaking-1.json` |
| [TS-FSRS](https://github.com/open-spaced-repetition/ts-fsrs) | latest MIT release | optional review scheduling | MIT | planned (phase 5), licence to re-check before bundling |
| [Vazirmatn](https://github.com/rastikerdar/vazirmatn) | v33.003 (font version 33.197) | Persian UI font | SIL OFL 1.1 | verified; shipped in `app/fonts/`, licence text in `licenses/OFL-1.1-Vazirmatn.txt` |
| [Source Serif 4](https://github.com/adobe-fonts/source-serif) | release branch (2023) | English headword font | SIL OFL 1.1 | verified; shipped in `app/fonts/`, licence text in `licenses/OFL-1.1-SourceSerif4.txt` |

## How the data is shipped

- `scripts/build_vocab.py` downloads the pinned sources into `data/cache/`
  (git-ignored), processes them, and writes one JSON shard per first letter into
  `site/data/vocab/`. The phone loads only the shard for the word being looked up
  and the service worker caches it for offline use.
- NGSL/NAWL headword lists ship as `site/data/wordlists.json` for the text
  profiler planned in phase 4.

## Not used, by policy

- Longman, Oxford and Cambridge dictionary text, and Cambridge IELTS books are
  copyrighted and are never scraped, republished or stored here. The app may link to
  them only.
- Tatoeba audio files are not downloaded or redistributed.

## Notes

- No paid API, no server and no secrets are used anywhere in this project.
- The NGSL/NAWL level tags are factual membership flags (word is/is not on the
  list), not republished list content; full lists ship only as headword arrays for
  the profiler.
