import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def check_links():
    sources = json.loads((ROOT / "data" / "sources.json").read_text(encoding="utf-8"))
    failures = 0
    for entry in sources:
        url = entry["url"]
        try:
            req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "ielts-coach-ci/1.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                status = resp.status
            if status < 400:
                print(f"ok: {url}")
            else:
                failures += 1
                print(f"WARN: {url} returned HTTP {status}")
        except Exception as exc:
            failures += 1
            print(f"WARN: {url} unreachable ({exc})")
    if failures:
        print(f"{failures} link(s) need attention (warning only, build not failed)")
    return 0


if __name__ == "__main__":
    sys.exit(check_links())
