import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GRAMMAR_PATH = ROOT / "data" / "grammar-1.json"


def load_grammar():
    return json.loads(GRAMMAR_PATH.read_text(encoding="utf-8"))


def test_grammar_file_has_enough_topics():
    data = load_grammar()
    assert data.get("review") == "needs human review"
    assert len(data["topics"]) >= 30


def test_topic_ids_are_unique():
    data = load_grammar()
    ids = [t["id"] for t in data["topics"]]
    assert len(ids) == len(set(ids))


def test_every_topic_has_rule_examples_and_eight_questions():
    data = load_grammar()
    for topic in data["topics"]:
        assert topic["title"].strip(), topic["id"]
        assert topic["rule"].strip(), topic["id"]
        assert len(topic["examples"]) == 3, topic["id"]
        assert all(e.strip() for e in topic["examples"]), topic["id"]
        assert len(topic["questions"]) == 8, topic["id"]


def test_every_question_has_one_valid_answer_and_explanation():
    data = load_grammar()
    for topic in data["topics"]:
        for i, q in enumerate(topic["questions"]):
            assert q["q"].strip(), (topic["id"], i)
            assert len(q["options"]) == 4, (topic["id"], i)
            assert all(o.strip() for o in q["options"]), (topic["id"], i)
            assert isinstance(q["answer"], int) and 0 <= q["answer"] < 4, (topic["id"], i)
            assert q["explain"].strip(), (topic["id"], i)


def test_no_duplicate_questions_within_a_topic():
    data = load_grammar()
    for topic in data["topics"]:
        prompts = [q["q"] for q in topic["questions"]]
        assert len(prompts) == len(set(prompts)), topic["id"]


def test_build_copies_grammar_data_into_site(site):
    payload = json.loads((site / "data" / "grammar-1.json").read_text(encoding="utf-8"))
    assert payload == load_grammar()


def test_service_worker_precaches_grammar_data(site):
    assert "./data/grammar-1.json" in (site / "sw.js").read_text(encoding="utf-8")


def test_index_links_grammar_and_dictation_screens(site):
    html = (site / "index.html").read_text(encoding="utf-8")
    assert 'id="screen-grammar"' in html
    assert 'id="screen-dictation"' in html
    assert 'data-nav="#/grammar"' in html
    assert 'data-nav="#/dictation"' in html


def test_app_js_wires_grammar_and_dictation(site):
    js = (site / "app.js").read_text(encoding="utf-8")
    import re
    m = re.search(r"DB_VERSION = (\d+)", js)
    assert m and int(m.group(1)) >= 3
    assert "renderGrammar" in js
    assert "renderDictation" in js
    assert "data/grammar-1.json" in js
