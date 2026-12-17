import hashlib
import json
import shutil
import struct
import sys
import zlib
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "scripts"))
from build_vocab import build_vocabulary, write_vocabulary

ROOT = Path(__file__).resolve().parent
APP_DIR = ROOT / "app"
DATA_DIR = ROOT / "data"
APK_PATH = ROOT / "apk" / "app-debug.apk"
DEFAULT_OUT = ROOT / "site"

REQUIRED_APP_FILES = ["index.html", "styles.css", "app.js", "sw.js", "manifest.webmanifest"]
SOURCE_KEYS = {"name", "url", "use", "licence"}

BRAND = (0x3D, 0x4C, 0xC0)
ICON_FG = (0xFF, 0xFF, 0xFF)


def write_png(width, height, rgba):
    def chunk(kind, payload):
        return (
            struct.pack(">I", len(payload))
            + kind
            + payload
            + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    rows = b"".join(b"\x00" + rgba[y * width * 4 : (y + 1) * width * 4] for y in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows, 9))
        + chunk(b"IEND", b"")
    )


def make_icon(size):
    center = size / 2
    ring = 0.30 * size
    rgba = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            r, g, b = BRAND
            if (x - center) ** 2 + (y - center) ** 2 <= ring**2:
                r, g, b = ICON_FG
            i = (y * size + x) * 4
            rgba[i : i + 4] = bytes((r, g, b, 0xFF))
    return write_png(size, size, bytes(rgba))


def load_sources():
    path = DATA_DIR / "sources.json"
    sources = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(sources, list) or not sources:
        raise ValueError("data/sources.json must be a non-empty list")
    for entry in sources:
        missing = SOURCE_KEYS - set(entry)
        if missing:
            raise ValueError(f"source entry missing keys: {sorted(missing)}")
        if not entry["url"].startswith("https://"):
            raise ValueError(f"source url must be https: {entry['url']}")
    return sources


def render_sources_html(sources, build_id):
    cards = []
    for s in sources:
        cards.append(
            "<div class=\"source-card\">"
            f"<b>{s['name']}</b>"
            f"<p class=\"muted\">{s['use']}</p>"
            f"<p class=\"licence\">Licence: {s['licence']}</p>"
            f"<a href=\"{s['url']}\" rel=\"noopener\">{s['url']}</a>"
            "</div>"
        )
    return (
        "<!doctype html>\n"
        "<html lang=\"fa\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\">\n"
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n"
        "<meta http-equiv=\"Content-Security-Policy\" content=\""
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
        "font-src 'self'; connect-src 'self'; media-src 'self' blob:; "
        "object-src 'none'; base-uri 'none'; form-action 'none'\">\n"
        "<title>منابع — IELTS Coach</title>\n"
        f"<link rel=\"stylesheet\" href=\"./styles.css\">\n</head>\n<body>\n<main>\n"
        f"<h2>منابع و مجوزها</h2>\n{''.join(cards)}\n"
        f"<p class=\"muted\">build {build_id}</p>\n"
        "</main>\n</body>\n</html>\n"
    )


def sw_precache_paths(site):
    sw_text = (site / "sw.js").read_text(encoding="utf-8")
    start = sw_text.index("[") + 1
    end = sw_text.index("];", start)
    block = sw_text[start:end]
    return [line.strip().rstrip(",").strip("\"' ") for line in block.splitlines() if line.strip().rstrip(",").strip()]


def build(out_dir=DEFAULT_OUT):
    out_dir = Path(out_dir)
    missing = [name for name in REQUIRED_APP_FILES if not (APP_DIR / name).is_file()]
    if missing:
        raise FileNotFoundError(f"missing app files: {missing}")
    sources = load_sources()

    if out_dir.exists():
        shutil.rmtree(out_dir)
    shutil.copytree(APP_DIR, out_dir)

    (out_dir / "data").mkdir(parents=True, exist_ok=True)
    (out_dir / "data" / "sources.json").write_text(
        json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    apk_included = False
    if APK_PATH.is_file():
        shutil.copyfile(APK_PATH, out_dir / "app-debug.apk")
        apk_included = True

    vocab_stats = write_vocabulary(out_dir, *build_vocabulary())

    grammar_path = DATA_DIR / "grammar-1.json"
    (out_dir / "data" / "grammar-1.json").write_text(
        grammar_path.read_text(encoding="utf-8"), encoding="utf-8"
    )
    for name in ("writing-1.json", "speaking-1.json"):
        (out_dir / "data" / name).write_text(
            (DATA_DIR / name).read_text(encoding="utf-8"), encoding="utf-8"
        )

    (out_dir / "icons").mkdir(parents=True, exist_ok=True)
    (out_dir / "icons" / "icon-192.png").write_bytes(make_icon(192))
    (out_dir / "icons" / "icon-512.png").write_bytes(make_icon(512))

    hasher = hashlib.sha256()
    for path in sorted(out_dir.rglob("*")):
        if path.is_file():
            hasher.update(path.relative_to(out_dir).as_posix().encode())
            hasher.update(path.read_bytes())
    build_id = hasher.hexdigest()[:12]

    (out_dir / "sources.html").write_text(
        render_sources_html(sources, build_id), encoding="utf-8"
    )
    (out_dir / "build-info.json").write_text(
        json.dumps(
            {
                "build_id": build_id,
                "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    missing_precache = [p for p in sw_precache_paths(out_dir) if not (out_dir / p.lstrip("./")).exists()]
    if missing_precache:
        raise FileNotFoundError(f"service worker precaches missing files: {missing_precache}")

    return {
        "out_dir": str(out_dir),
        "build_id": build_id,
        "files": sum(1 for p in out_dir.rglob("*") if p.is_file()),
        "apk_included": apk_included,
    }


def main(argv=None):
    out_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUT
    result = build(out_dir)
    print(f"built {result['files']} files into {result['out_dir']} (build {result['build_id']})")


if __name__ == "__main__":
    main()
