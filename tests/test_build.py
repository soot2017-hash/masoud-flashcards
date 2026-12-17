import json
import re
from pathlib import Path

import build

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_OUTPUTS = [
    "index.html",
    "styles.css",
    "app.js",
    "sw.js",
    "manifest.webmanifest",
    "sources.html",
    "build-info.json",
    "data/sources.json",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "fonts/Vazirmatn-Regular.woff2",
    "fonts/Vazirmatn-Bold.woff2",
    "fonts/SourceSerif4-Semibold.woff2",
]

SHELL_FILES = ["index.html", "styles.css", "app.js", "sw.js", "manifest.webmanifest"]
SHELL_BUDGET_BYTES = 500 * 1024

CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
    "font-src 'self'; connect-src 'self'; media-src 'self' blob:; "
    "object-src 'none'; base-uri 'none'; form-action 'none'"
)

SECRET_PATTERNS = [
    r"api[_-]?key",
    r"AIza[0-9A-Za-z_-]{10,}",
    r"sk-[A-Za-z0-9]{16,}",
    r"ghp_[A-Za-z0-9]{20,}",
    r"xoxb-[A-Za-z0-9-]{10,}",
    r"Bearer [A-Za-z0-9._-]{16,}",
]


def test_required_outputs_exist(site):
    for name in REQUIRED_OUTPUTS:
        assert (site / name).is_file(), name


def test_manifest_is_valid_json_with_required_fields(site):
    manifest = json.loads((site / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert manifest["lang"] == "fa"
    assert manifest["dir"] == "rtl"
    assert manifest["display"] == "standalone"
    assert manifest["start_url"] == "./"
    assert manifest["icons"]


def test_icons_are_png(site):
    for name in ["icons/icon-192.png", "icons/icon-512.png"]:
        data = (site / name).read_bytes()
        assert data.startswith(b"\x89PNG\r\n\x1a\n"), name


def test_shell_is_rtl_persian_with_bottom_nav(site):
    html = (site / "index.html").read_text(encoding="utf-8")
    assert 'lang="fa"' in html
    assert 'dir="rtl"' in html
    for label in ["امروز", "واژگان", "مهارت‌ها", "پیشرفت", "منابع", "تنظیمات"]:
        assert label in html
    assert "<nav" in html
    assert 'id="back"' in html


def test_fonts_are_self_hosted_not_google(site):
    css = (site / "styles.css").read_text(encoding="utf-8")
    html = (site / "index.html").read_text(encoding="utf-8")
    assert "fonts.googleapis.com" not in css + html
    assert "Vazirmatn-Regular.woff2" in css
    assert "SourceSerif4-Semibold.woff2" in css


def test_service_worker_precache_files_exist(site):
    paths = build.sw_precache_paths(site)
    assert paths
    for path in paths:
        assert (site / path.lstrip("./")).exists(), path


def test_sources_data_valid_and_rendered(site):
    sources = json.loads((site / "data" / "sources.json").read_text(encoding="utf-8"))
    assert len(sources) >= 4
    for entry in sources:
        assert set(entry) >= build.SOURCE_KEYS, entry
        assert entry["url"].startswith("https://"), entry
    html = (site / "sources.html").read_text(encoding="utf-8")
    for entry in sources:
        assert entry["name"] in html
        assert entry["licence"] in html


def test_strict_csp_on_every_page(site):
    for name in ["index.html", "sources.html"]:
        html = (site / name).read_text(encoding="utf-8")
        assert CSP in html, name


def test_no_third_party_runtime_sources(site):
    for name in ["index.html", "sources.html", "styles.css", "sw.js"]:
        text = (site / name).read_text(encoding="utf-8")
        for line in text.splitlines():
            if "<script" in line or "<link" in line or "<img" in line:
                assert "http://" not in line and "https://" not in line, (name, line)


def test_app_shell_under_budget(site):
    total = sum((site / name).stat().st_size for name in SHELL_FILES)
    assert total < SHELL_BUDGET_BYTES, f"shell is {total} bytes"


def test_no_secrets_or_fake_progress(site):
    for path in site.rglob("*"):
        if not path.is_file():
            continue
        head = path.read_bytes()[:1024]
        if b"\x00" in head:
            continue
        text = path.read_bytes().decode("utf-8", errors="ignore")
        for pattern in SECRET_PATTERNS:
            assert not re.search(pattern, text, re.IGNORECASE), f"{path} contains {pattern}"
    assert 'class="done"' not in (site / "index.html").read_text(encoding="utf-8")


def test_build_is_deterministic_per_content(site, site_factory):
    info = json.loads((site / "build-info.json").read_text(encoding="utf-8"))
    assert len(info["build_id"]) == 12
    other = site_factory()
    other_info = json.loads((other / "build-info.json").read_text(encoding="utf-8"))
    assert info["build_id"] == other_info["build_id"]
    static = lambda root: {
        p.relative_to(root).as_posix()
        for p in root.rglob("*")
        if p.is_file() and p.name != "build-info.json"
    }
    assert static(site) == static(other)
    for rel in static(site):
        assert (site / rel).read_bytes() == (other / rel).read_bytes(), rel


def test_apk_shipped_when_present(site):
    repo_apk = ROOT / "apk" / "app-debug.apk"
    if repo_apk.is_file():
        shipped = site / "app-debug.apk"
        assert shipped.is_file()
        assert shipped.read_bytes() == repo_apk.read_bytes()
        assert "app-debug.apk" in (site / "index.html").read_text(encoding="utf-8")


def test_deploy_workflow_matches_spec():
    workflow = (ROOT / ".github/workflows/deploy.yml").read_text(encoding="utf-8")
    assert "actions/deploy-pages@v4" in workflow
    assert "python build.py" in workflow
    assert "pytest" in workflow
    assert "github-pages" in workflow
    assert "id-token: write" in workflow


def test_app_reliability_behaviours():
    js = (ROOT / "app/app.js").read_text(encoding="utf-8")
    assert "indexedDB" in js
    assert "exportData" in js
    assert "confirm(" in js
    assert "navigator.storage" in js and "persist" in js
    assert "last-backup" in js
    assert "SKIP_WAITING" in js
    assert "textContent" in js
    assert "document.write" not in js and "innerHTML" not in js


def test_progress_md_is_current():
    text = (ROOT / "PROGRESS.md").read_text(encoding="utf-8")
    for section in ["Done", "In progress", "Next step", "Open questions"]:
        assert f"## {section}" in text
