import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


def capture(site_dir, out_dir, label):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    import http.server
    import threading

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    handler = lambda *args, **kwargs: QuietHandler(*args, directory=str(site_dir), **kwargs)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for scheme, name in [("light", label + "-light"), ("dark", label + "-dark")]:
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
                color_scheme=scheme,
            )
            page = context.new_page()
            page.goto(url + "#/writing")
            page.wait_for_load_state("networkidle")
            page.locator("#writing-prompts li button").first.click()
            page.wait_for_selector("#writing-text")
            page.locator("#writing-text").fill("Some people argue that remote work makes teams less connected, while others point to rising productivity.")
            page.wait_for_timeout(300)
            page.screenshot(path=str(out_dir / f"{name}.png"))
            context.close()
        browser.close()
    server.shutdown()
    print(f"screenshots written to {out_dir}")


if __name__ == "__main__":
    capture(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "phase")
