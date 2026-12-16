# Attribution

Every source used or planned by IELTS Coach, with version and licence. Each entry is
re-checked before the data it describes is actually shipped; entries marked
"verified" had their licence checked against the source's own repository or site at
the time of writing. Nothing is bundled before that check.

| Source | Version | Used for | Licence | Status |
|---|---|---|---|---|
| [Open English WordNet 2025](https://github.com/globalwordnet/english-wordnet) / [en-word.net/downloads](https://en-word.net/downloads) | 2025 edition | definitions, per-sense synonyms/antonyms | CC BY 4.0 | planned (phase 2), licence to re-check before bundling |
| [NGSL 1.2](https://www.newgeneralservicelist.com/) | 1.2 | frequency levels | CC BY-SA 4.0 | planned (phase 2), licence to re-check before bundling |
| [NAWL 1.2](https://www.newgeneralservicelist.com/) | 1.2 | academic word levels | CC BY-SA 4.0 | planned (phase 2), licence to re-check before bundling |
| [Tatoeba](https://tatoeba.org/) | current extracts | example sentences, cloze, dictation (text only) | CC BY 2.0 FR or CC0, per sentence | planned (phase 3); audio is NOT used, licences vary per sentence and are checked per export |
| [TS-FSRS](https://github.com/open-spaced-repetition/ts-fsrs) | latest MIT release | optional review scheduling | MIT | planned (phase 2+), licence to re-check before bundling |
| [Vazirmatn](https://github.com/rastikerdar/vazirmatn) | v33.003 (font version 33.197) | Persian UI font | SIL OFL 1.1 | verified; shipped in `app/fonts/`, licence text in `licenses/OFL-1.1-Vazirmatn.txt` |
| [Source Serif 4](https://github.com/adobe-fonts/source-serif) | release branch (2023) | English headword font | SIL OFL 1.1 | verified; shipped in `app/fonts/`, licence text in `licenses/OFL-1.1-SourceSerif4.txt` |

## Not used, by policy

- Longman, Oxford and Cambridge dictionary text, and Cambridge IELTS books are
  copyrighted and are never scraped, republished or stored here. The app may link to
  them only.
- Tatoeba audio files are not downloaded or redistributed.

## Notes

- Dataset shards built from the sources above carry the source's licence notice in
  the shard metadata and in the in-app "Sources" page (`data/sources.json`).
- No paid API, no server and no secrets are used anywhere in this project.
