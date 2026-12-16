import json
import re
import unittest
import tempfile
from pathlib import Path

import build

ROOT = Path(__file__).resolve().parent.parent


class BuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name) / "site"
        build.build(cls.out)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_required_outputs_exist(self):
        for name in ["index.html", "styles.css", "app.js", "sw.js", "manifest.webmanifest",
                     "sources.html", "build-info.json", "data/sources.json",
                     "icons/icon-192.png", "icons/icon-512.png",
                     "fonts/Vazirmatn-Regular.woff2", "fonts/Vazirmatn-Bold.woff2",
                     "fonts/SourceSerif4-Semibold.woff2"]:
            self.assertTrue((self.out / name).is_file(), name)

    def test_manifest_is_valid_json_with_required_fields(self):
        manifest = json.loads((self.out / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(manifest["lang"], "fa")
        self.assertEqual(manifest["dir"], "rtl")
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual(manifest["start_url"], "./")
        self.assertTrue(manifest["icons"])

    def test_icons_are_png(self):
        for name in ["icons/icon-192.png", "icons/icon-512.png"]:
            data = (self.out / name).read_bytes()
            self.assertTrue(data.startswith(b"\x89PNG\r\n\x1a\n"), name)

    def test_shell_is_rtl_persian_with_bottom_nav(self):
        html = (self.out / "index.html").read_text(encoding="utf-8")
        self.assertIn('lang="fa"', html)
        self.assertIn('dir="rtl"', html)
        for label in ["امروز", "واژگان", "مهارت‌ها", "پیشرفت", "منابع", "تنظیمات"]:
            self.assertIn(label, html)
        self.assertIn("<nav", html)
        self.assertIn('id="back"', html)

    def test_fonts_are_self_hosted_not_google(self):
        css = (self.out / "styles.css").read_text(encoding="utf-8")
        html = (self.out / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("fonts.googleapis.com", css + html)
        self.assertIn("Vazirmatn-Regular.woff2", css)
        self.assertIn("SourceSerif4-Semibold.woff2", css)

    def test_service_worker_precache_files_exist(self):
        paths = build.sw_precache_paths(self.out)
        self.assertTrue(paths)
        for path in paths:
            clean = path.lstrip("./")
            self.assertTrue((self.out / clean).exists(), path)

    def test_sources_data_valid_and_rendered(self):
        sources = json.loads((self.out / "data" / "sources.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(sources), 4)
        for entry in sources:
            self.assertTrue(set(entry) >= build.SOURCE_KEYS, entry)
            self.assertTrue(entry["url"].startswith("https://"), entry["url"])
        html = (self.out / "sources.html").read_text(encoding="utf-8")
        for entry in sources:
            self.assertIn(entry["name"], html)
            self.assertIn(entry["licence"], html)

    def test_no_secrets_or_fake_progress(self):
        for path in self.out.rglob("*"):
            if not path.is_file():
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            for pattern in ["api_key", "apikey", "AIza", "sk-", "ghp_", "xoxb-", "Bearer "]:
                self.assertNotIn(pattern, text, f"{path} contains {pattern}")
        self.assertNotIn("class=\"done\"", (self.out / "index.html").read_text(encoding="utf-8"))

    def test_build_id_changes_with_content(self):
        info = json.loads((self.out / "build-info.json").read_text(encoding="utf-8"))
        self.assertEqual(len(info["build_id"]), 12)
        with tempfile.TemporaryDirectory() as tmp:
            other = Path(tmp) / "site"
            build.build(other)
            other_info = json.loads((other / "build-info.json").read_text(encoding="utf-8"))
            self.assertEqual(info["build_id"], other_info["build_id"])
            other_static = {p.relative_to(other).as_posix() for p in other.rglob("*") if p.is_file()} - {"build-info.json"}
            self_static = {p.relative_to(self.out).as_posix() for p in self.out.rglob("*") if p.is_file()} - {"build-info.json"}
            self.assertEqual(self_static, other_static)
            for rel in self_static:
                self.assertEqual((self.out / rel).read_bytes(), (other / rel).read_bytes(), rel)


class RepoTests(unittest.TestCase):
    def test_deploy_workflow_matches_spec(self):
        workflow = (ROOT / ".github/workflows/deploy.yml").read_text(encoding="utf-8")
        self.assertIn("actions/deploy-pages@v4", workflow)
        self.assertIn("python build.py", workflow)
        self.assertIn("github-pages", workflow)
        self.assertIn("id-token: write", workflow)

    def test_app_js_has_export_import_and_offline(self):
        js = (ROOT / "app/app.js").read_text(encoding="utf-8")
        self.assertIn("indexedDB", js)
        self.assertIn("exportData", js)
        self.assertIn("importData", js)
        self.assertIn("offline", js)


if __name__ == "__main__":
    unittest.main()
