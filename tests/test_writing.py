import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load(name):
    return json.loads((ROOT / "data" / name).read_text(encoding="utf-8"))


def test_writing_data_shape():
    data = load("writing-1.json")
    assert data.get("review") == "needs human review"
    assert len(data["task2"]) >= 10
    assert len(data["task1_academic"]) >= 6
    assert len(data["task1_general"]) >= 4
    for group in ("task2", "task1_academic", "task1_general"):
        ids = [p["id"] for p in data[group]]
        assert len(ids) == len(set(ids)), group
        for p in data[group]:
            assert p["prompt"].strip(), p["id"]
            assert p["type"].strip(), p["id"]
            assert p["minWords"] in (150, 250), p["id"]
    assert len(data["checklist"]) >= 6
    assert all(item.strip() for item in data["checklist"])


def test_speaking_data_shape():
    data = load("speaking-1.json")
    assert data.get("review") == "needs human review"
    for part, minimum in (("part1", 6), ("part2", 8), ("part3", 6)):
        ids = [item["id"] for item in data[part]]
        assert len(ids) == len(set(ids)), part
        assert len(ids) >= minimum, part
        for item in data[part]:
            if part == "part2":
                assert item["title"].strip(), item["id"]
                assert len(item["bullets"]) == 4, item["id"]
            else:
                assert item["topic"].strip(), item["id"]
                assert len(item["questions"]) == 4, item["id"]
                assert all(q.strip() for q in item["questions"]), item["id"]


def test_build_copies_phase4_data_into_site(site):
    for name in ("writing-1.json", "speaking-1.json"):
        payload = json.loads((site / "data" / name).read_text(encoding="utf-8"))
        assert payload == load(name)


def test_service_worker_precaches_phase4_data(site):
    sw = (site / "sw.js").read_text(encoding="utf-8")
    assert "./data/writing-1.json" in sw
    assert "./data/speaking-1.json" in sw


def test_index_links_writing_and_speaking(site):
    html = (site / "index.html").read_text(encoding="utf-8")
    assert 'id="screen-writing"' in html
    assert 'id="screen-speaking"' in html
    assert 'data-nav="#/writing"' in html
    assert 'data-nav="#/speaking"' in html


def test_app_js_wires_writing_and_speaking(site):
    js = (site / "app.js").read_text(encoding="utf-8")
    import re
    m = re.search(r"DB_VERSION = (\d+)", js)
    assert m and int(m.group(1)) >= 4
    assert "attempts" in js
    assert "renderWriting" in js
    assert "renderSpeaking" in js
    assert "MediaRecorder" in js
