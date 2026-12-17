import json

import pytest

_cache = {}


@pytest.fixture(scope="session")
def vocab_dir(site):
    return site / "data" / "vocab"


def all_words(vocab_dir):
    key = str(vocab_dir)
    if key not in _cache:
        words = {}
        for path in sorted(vocab_dir.glob("*.json")):
            words.update(json.loads(path.read_text(encoding="utf-8"))["words"])
        _cache[key] = words
    return _cache[key]


def test_shards_exist_for_every_letter(vocab_dir):
    letters = {p.stem for p in vocab_dir.glob("*.json")}
    assert letters == set("abcdefghijklmnopqrstuvwxyz"), sorted(letters)


def test_wordlists_counts_match_sources(site):
    lists = json.loads((site / "data/wordlists.json").read_text(encoding="utf-8"))
    assert len(lists["ngsl"]) == 2809
    assert len(lists["nawl"]) == 959
    assert all(w == w.lower() for w in lists["ngsl"] + lists["nawl"])


def test_every_word_has_pos_with_defined_senses(vocab_dir):
    for path in sorted(vocab_dir.glob("*.json")):
        letter = path.stem
        for word, data in json.loads(path.read_text(encoding="utf-8"))["words"].items():
            assert word == word.lower(), word
            assert word[0] == letter, word
            assert data["pos"], word
            assert isinstance(data["level"], dict), word
            for pos, senses in data["pos"].items():
                assert pos in {"n", "v", "a", "s", "r"}, (word, pos)
                assert senses, (word, pos)
                for sense in senses:
                    assert sense["def"].strip(), (word, pos, sense["id"])


def test_sense_ids_are_globally_unique(vocab_dir):
    seen = set()
    for path in sorted(vocab_dir.glob("*.json")):
        for data in json.loads(path.read_text(encoding="utf-8"))["words"].values():
            for senses in data["pos"].values():
                for sense in senses:
                    assert sense["id"] not in seen, sense["id"]
                    seen.add(sense["id"])


def test_no_empty_definitions_or_examples(vocab_dir):
    for path in sorted(vocab_dir.glob("*.json")):
        for data in json.loads(path.read_text(encoding="utf-8"))["words"].values():
            for senses in data["pos"].values():
                for sense in senses:
                    assert sense["def"].strip(), sense["id"]
                    assert len(sense["ex"]) <= 2
                    assert all(ex.strip() for ex in sense["ex"]), sense["id"]
                    assert all(s.strip() for s in sense["syn"] + sense["ant"]), sense["id"]


def test_synonyms_and_antonyms_are_known_words(vocab_dir):
    known = all_words(vocab_dir)
    for path in sorted(vocab_dir.glob("*.json")):
        for data in json.loads(path.read_text(encoding="utf-8"))["words"].values():
            for senses in data["pos"].values():
                for sense in senses:
                    for word in sense["syn"] + sense["ant"]:
                        assert word.lower() in known, (sense["id"], word)


def test_spot_checks(vocab_dir):
    words = all_words(vocab_dir)
    sustainable = words["sustainable"]
    assert "a" in sustainable["pos"]
    assert sustainable["level"]["nawl"] is True
    assert "sustainability" in sustainable["family"]
    assert set(words["dog"]["pos"]) >= {"n", "v"}
    assert words["dog"]["level"]["ngsl"] is True
    good_ants = {a for sense in words["good"]["pos"]["a"] for a in sense["ant"]}
    assert "bad" in good_ants
    assert words["sustainable"]["pron"]


def test_shard_sizes_are_phone_friendly(vocab_dir):
    sizes = {p.name: p.stat().st_size for p in vocab_dir.glob("*.json")}
    assert sum(sizes.values()) < 60 * 1024 * 1024
    assert max(sizes.values()) < 6 * 1024 * 1024
