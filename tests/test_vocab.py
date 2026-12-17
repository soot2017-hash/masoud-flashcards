import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOCAB_DIR = ROOT / "site" / "data" / "vocab"


def load_shard(letter):
    return json.loads((VOCAB_DIR / f"{letter}.json").read_text(encoding="utf-8"))["words"]


def all_words():
    words = {}
    for path in sorted(VOCAB_DIR.glob("*.json")):
        words.update(json.loads(path.read_text(encoding="utf-8"))["words"])
    return words


def test_shards_exist_for_every_letter():
    assert VOCAB_DIR.is_dir()
    letters = {p.stem for p in VOCAB_DIR.glob("*.json")}
    assert letters == set("abcdefghijklmnopqrstuvwxyz"), sorted(letters)


def test_wordlists_counts_match_sources():
    lists = json.loads((ROOT / "site/data/wordlists.json").read_text(encoding="utf-8"))
    assert len(lists["ngsl"]) == 2809
    assert len(lists["nawl"]) == 959
    assert all(w == w.lower() for w in lists["ngsl"] + lists["nawl"])


def test_every_word_has_pos_with_defined_senses():
    for letter in "abcdefghijklmnopqrstuvwxyz":
        for word, data in load_shard(letter).items():
            assert word == word.lower(), word
            assert word[0] == letter, word
            assert data["pos"], word
            assert isinstance(data["level"], dict), word
            for pos, senses in data["pos"].items():
                assert pos in {"n", "v", "a", "s", "r"}, (word, pos)
                assert senses, (word, pos)
                for sense in senses:
                    assert sense["def"].strip(), (word, pos, sense["id"])


def test_sense_ids_are_globally_unique():
    seen = set()
    for path in sorted(VOCAB_DIR.glob("*.json")):
        for data in json.loads(path.read_text(encoding="utf-8"))["words"].values():
            for senses in data["pos"].values():
                for sense in senses:
                    assert sense["id"] not in seen, sense["id"]
                    seen.add(sense["id"])


def test_no_empty_definitions_or_examples():
    for path in sorted(VOCAB_DIR.glob("*.json")):
        for data in json.loads(path.read_text(encoding="utf-8"))["words"].values():
            for senses in data["pos"].values():
                for sense in senses:
                    assert sense["def"].strip(), sense["id"]
                    assert len(sense["ex"]) <= 2
                    assert all(ex.strip() for ex in sense["ex"]), sense["id"]
                    assert all(s.strip() for s in sense["syn"] + sense["ant"]), sense["id"]


def test_synonyms_and_antonyms_are_known_words():
    known = all_words()
    for path in sorted(VOCAB_DIR.glob("*.json")):
        for data in json.loads(path.read_text(encoding="utf-8"))["words"].values():
            for senses in data["pos"].values():
                for sense in senses:
                    for word in sense["syn"] + sense["ant"]:
                        assert word.lower() in known, (sense["id"], word)


def test_spot_checks():
    words = all_words()
    sustainable = words["sustainable"]
    assert "a" in sustainable["pos"]
    assert sustainable["level"]["nawl"] is True
    assert "sustainability" in sustainable["family"]
    assert set(words["dog"]["pos"]) >= {"n", "v"}
    assert words["dog"]["level"]["ngsl"] is True
    good_ants = {a for sense in words["good"]["pos"]["a"] for a in sense["ant"]}
    assert "bad" in good_ants
    assert words["sustainable"]["pron"]


def test_shard_sizes_are_phone_friendly():
    sizes = {p.name: p.stat().st_size for p in VOCAB_DIR.glob("*.json")}
    assert sum(sizes.values()) < 60 * 1024 * 1024
    assert max(sizes.values()) < 6 * 1024 * 1024
