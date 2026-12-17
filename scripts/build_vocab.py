import csv
import gzip
import hashlib
import io
import json
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data" / "cache"

WORDNET_URL = "https://en-word.net/downloads/english-wordnet-2025-json.zip"
NGSL_URL = "https://www.newgeneralservicelist.com/s/NGSL_12_lemmatized_for_teaching.csv"
NAWL_URL = "https://www.newgeneralservicelist.com/s/NAWL_12_lemmatized_for_teaching.csv"

POI_LABEL = {"n": "noun", "v": "verb", "a": "adjective", "s": "adjective", "r": "adverb"}
MAX_EXAMPLES = 2
MAX_SYNONYMS = 6
MAX_FAMILY = 8


def fetch(url):
    CACHE.mkdir(parents=True, exist_ok=True)
    name = hashlib.sha256(url.encode()).hexdigest()[:16] + "-" + url.rsplit("/", 1)[-1]
    path = CACHE / name
    if not path.is_file():
        req = urllib.request.Request(url, headers={"User-Agent": "ielts-coach-build/1.0"})
        with urllib.request.urlopen(req, timeout=120) as resp, open(path, "wb") as out:
            shutil.copyfileobj(resp, out)
    return path


def load_wordnet():
    zip_path = fetch(WORDNET_URL)
    wn_dir = CACHE / "wordnet-2025"
    marker = wn_dir / ".done"
    if not marker.is_file():
        if wn_dir.exists():
            shutil.rmtree(wn_dir)
        wn_dir.mkdir(parents=True)
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(wn_dir)
        marker.write_text("ok")
    entries = {}
    for path in sorted(wn_dir.glob("entries-*.json")):
        entries.update(json.loads(path.read_text(encoding="utf-8")))
    synsets = {}
    for path in sorted(wn_dir.glob("*.json")):
        if path.name.startswith("entries-"):
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            synsets.update(data)
    return entries, synsets


def load_wordlist(url):
    text = fetch(url).read_text(encoding="utf-8", errors="ignore")
    rows = list(csv.reader(io.StringIO(text)))
    families = []
    for row in rows:
        if not row or row[0].startswith("#") or row[0] in ("", "Word"):
            continue
        families.append([cell.strip().lower() for cell in row if cell.strip()])
    return families


def sense_word(sense_id):
    return sense_id.split("%", 1)[0].lower().replace("_", " ")


def sources_digest():
    digest = hashlib.sha256()
    for url in (WORDNET_URL, NGSL_URL, NAWL_URL):
        digest.update(url.encode())
        digest.update(fetch(url).read_bytes())
    return digest.hexdigest()


def build_vocabulary():
    processed = CACHE / "processed"
    meta_path = processed / "meta.json"
    shards_path = processed / "shards.json"
    lists_path = processed / "lists.json"
    digest = sources_digest()
    if meta_path.is_file() and json.loads(meta_path.read_text()) == digest and shards_path.is_file():
        return (
            json.loads(shards_path.read_text(encoding="utf-8")),
            json.loads(lists_path.read_text(encoding="utf-8"))["ngsl"],
            json.loads(lists_path.read_text(encoding="utf-8"))["nawl"],
        )

    entries, synsets = load_wordnet()
    ngsl = load_wordlist(NGSL_URL)
    nawl = load_wordlist(NAWL_URL)
    ngsl_words = {word for family in ngsl for word in family}
    ngsl_heads = [family[0] for family in ngsl]
    nawl_words = {word for family in nawl for word in family}
    nawl_heads = [family[0] for family in nawl]

    sense_to_word = {}
    for word, by_pos in entries.items():
        if not isinstance(by_pos, dict):
            continue
        for pos_data in by_pos.values():
            for sense in pos_data.get("sense", []):
                sense_to_word[sense["id"]] = word.lower()

    words = {}
    known_words = set()
    for word, by_pos in entries.items():
        if isinstance(by_pos, dict) and word == word.lower() and word and "a" <= word[0] <= "z":
            known_words.add(word)
    for word, by_pos in entries.items():
        if not isinstance(by_pos, dict):
            continue
        lowered = word.lower()
        if not lowered or not ("a" <= lowered[0] <= "z"):
            continue
        if word != lowered:
            continue
        pos_senses = {}
        family = set()
        pronunciations = []
        for pos_key, pos_data in by_pos.items():
            pos = pos_key.split("-")[0]
            if pos not in POI_LABEL or not isinstance(pos_data, dict):
                continue
            pronunciations += [
                p["value"] for p in pos_data.get("pronunciation", []) if p.get("value")
            ]
            senses = []
            for sense in pos_data.get("sense", []):
                synset = synsets.get(sense.get("synset"))
                if not synset:
                    continue
                definitions = synset.get("definition") or []
                if not definitions or not definitions[0].strip():
                    continue
                for derived in sense.get("derivation", []):
                    related = sense_word(derived)
                    if related != lowered and related in known_words:
                        family.add(related)
                antonyms = [sense_word(a) for a in sense.get("antonym", [])]
                antonyms = [a for a in antonyms if a != lowered and a in known_words]
                members = [
                    m
                    for m in synset.get("members", [])
                    if m.lower() != lowered and m.lower() in known_words
                ]
                examples = []
                for ex in (synset.get("example") or []):
                    if isinstance(ex, dict):
                        ex = ex.get("text", "")
                    if isinstance(ex, str) and ex.strip():
                        examples.append(ex.strip())
                senses.append(
                    {
                        "id": sense["id"],
                        "def": definitions[0].strip(),
                        "ex": examples[:MAX_EXAMPLES],
                        "syn": members[:MAX_SYNONYMS],
                        "ant": antonyms[:MAX_SYNONYMS],
                    }
                )
            if senses:
                pos_senses[pos] = senses
        if not pos_senses:
            continue
        if lowered in ngsl_words:
            for fam in ngsl:
                if fam and fam[0] == lowered:
                    family.update(f for f in fam[1:] if f != lowered)
        words[lowered] = {
            "pron": pronunciations[0] if pronunciations else "",
            "pos": pos_senses,
            "family": sorted(family)[:MAX_FAMILY],
            "level": {"ngsl": lowered in ngsl_words, "nawl": lowered in nawl_words},
        }

    shards = {}
    for word, data in words.items():
        shards.setdefault(word[0], {})
        shards[word[0]][word] = data

    processed.mkdir(parents=True, exist_ok=True)
    shards_path.write_text(json.dumps(shards, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    lists_path.write_text(
        json.dumps({"ngsl": ngsl_heads, "nawl": nawl_heads}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    meta_path.write_text(json.dumps(digest))

    return shards, ngsl_heads, nawl_heads


def write_vocabulary(out_dir, shards, ngsl_heads, nawl_heads):
    vocab_dir = out_dir / "data" / "vocab"
    if vocab_dir.exists():
        shutil.rmtree(vocab_dir)
    vocab_dir.mkdir(parents=True)
    total_words = 0
    for letter in sorted(shards):
        payload = json.dumps({"words": shards[letter]}, ensure_ascii=False, separators=(",", ":"))
        (vocab_dir / f"{letter}.json").write_text(payload, encoding="utf-8")
        total_words += len(shards[letter])
    (out_dir / "data" / "wordlists.json").write_text(
        json.dumps({"ngsl": ngsl_heads, "nawl": nawl_heads}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return {"shards": len(shards), "words": total_words}


def main(argv=None):
    out_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "site"
    shards, ngsl_heads, nawl_heads = build_vocabulary()
    stats = write_vocabulary(out_dir, shards, ngsl_heads, nawl_heads)
    print(f"vocab: {stats['words']} words in {stats['shards']} shards")


if __name__ == "__main__":
    main()
