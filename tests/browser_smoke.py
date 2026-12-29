"""Exercise Langley Trades at a project subpath in Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_popup(browser, base, screenshots):
    # Use the actual MapLibre renderer with a local blank style and a centred fixture.
    page = browser.new_page(viewport={"width": 320, "height": 760}, color_scheme="dark")
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
    page.route("**/config.json", lambda route: route.fulfill(json={"mapStyle": base + "/test-style.json", "query": "roofing"}))
    page.route("**/test-style.json", lambda route: route.fulfill(json={"version": 8, "sources": {}, "layers": []}))
    page.route("**/data/index.json", lambda route: route.fulfill(json={"captures": [{"id": "fixture", "file": "test.json"}]}))
    row = {"lat": 49.1, "lon": -122.6, "trade": "Roofing", "street": "Example Road"}
    page.route("**/data/test.json", lambda route: route.fulfill(json={
        "retrieved": "20261101T000000Z", "coverage": "full", "licences": [
            dict(row, name="One Roofing", phone="604-555-0100 ext 42"),
            dict(row, name="<Two>", phone=""), dict(row, name="Three", phone="555-0102"),
        ]}))
    page.goto(base + "/langleytrades/")
    canvas = page.locator("#map canvas")
    canvas.scroll_into_view_if_needed()
    popup = page.locator(".maplibregl-popup-content")
    # Retry while the GeoJSON worker indexes the point.
    for _ in range(60):
        canvas.click()
        if popup.is_visible():
            break
        page.wait_for_timeout(100)
    assert popup.is_visible()
    for scheme in ("light", "dark"):
        page.emulate_media(color_scheme=scheme)
        assert popup.evaluate("e => getComputedStyle(e).backgroundColor") == "rgb(255, 255, 255)"
        for item in ("strong", "button.maplibregl-popup-close-button"):
            assert popup.locator(item).evaluate("e => getComputedStyle(e).color") == "rgb(0, 0, 0)"
    outer = page.locator("#map").bounding_box()
    box = popup.bounding_box()
    for axis, size in (("x", "width"), ("y", "height")):
        assert outer[axis] <= box[axis] and box[axis] + box[size] <= outer[axis] + outer[size]
    popup.locator(".maplibregl-popup-close-button").click(trial=True, timeout=3000)
    page.locator("#map").screenshot(path=str(screenshots / "mobile-popup.png"))
    assert popup.locator("strong").inner_text() == "One Roofing"
    for link in (popup.locator("a"), page.locator("#rows a")):
        assert link.get_attribute("href") == "tel:+16045550100;ext=42"
    popup.locator("select").select_option("1")
    assert popup.locator("strong").inner_text() == "<Two>"
    assert "No phone listed" in popup.inner_text()
    assert popup.locator("a").count() == 0
    popup.locator("select").select_option("2")
    assert "555-0102" in popup.inner_text() and popup.locator("a").count() == 0
    page.locator("#query").fill("No matching record")
    assert popup.count() == 0
    page.locator("#query").fill("Example Road")
    link = page.locator("#share").get_attribute("href")
    assert link == "?q=Example+Road#map"
    page.locator("#change").select_option("left")
    assert page.locator("#share").get_attribute("href") == "?q=Example+Road&change=left#map"
    assert "Comparisons require two full files" in page.locator("#finding").inner_text()
    page.goto(base + "/langleytrades/" + link)
    popup.wait_for()
    assert page.locator("#change").input_value() == "all"
    assert page.locator("#query").input_value() == "Example Road"
    assert popup.locator("option").count() == 3
    assert page.evaluate("localStorage.getItem('coolcode:langleytrades:change')") == "left"
    page.close()


def check_exact_trade(browser, base):
    page = browser.new_page(viewport={"width": 320, "height": 760})
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
    page.route("**/vendor/maplibre-gl.js", lambda route: route.abort())
    page.route("**/data/index.json", lambda route: route.fulfill(json={"captures": [
        {"id": "recent", "file": "recent.json"}, {"id": "prior", "file": "prior.json"}]}))
    base_row = {"trade": "GENERAL CONTRACTOR", "name": "Example", "street": "OUT OF TOWN", "community": "Test"}
    latest = {"retrieved": "20261204T084458Z", "coverage": "full", "licences": [
        base_row, dict(base_row, name="Two", phone="555-0100"), dict(base_row, name="Three", street="Main"),
        dict(base_row, trade="Builder", name="General Contractor Ltd")]}
    page.route("**/data/recent.json", lambda route: route.fulfill(json=latest))
    page.route("**/data/prior.json", lambda route: route.fulfill(json={
        "retrieved": "20261123T190149Z", "coverage": "full", "licences": [dict(base_row, street="Broadway")]}))
    page.goto(base + "/langleytrades/?q=general+contractor")
    page.wait_for_selector("#rows tr")
    assert page.locator("#rows tr").count() == 4
    page.locator("#exact").check()
    assert page.locator("#rows tr").count() == 3
    finding = page.locator("#finding").inner_text()
    assert "2 marked OUT OF TOWN" in finding and "1 has no phone listed" in finding
    assert "2026" in finding and "PT" in finding
    assert page.locator(".verify a[href^='https://www.tol.ca/']").count() == 2
    page.locator("#community").select_option("Test")
    page.locator("#change").select_option("left")
    assert "Broadway" in page.locator("#rows").inner_text()
    assert "Nov" in page.locator("#finding").inner_text()
    link = page.locator("#share").get_attribute("href")
    assert link == "?q=general+contractor&exact=1&community=Test&change=left#map"
    page.goto(base + "/langleytrades/" + link)
    page.wait_for_selector("#rows tr")
    assert page.locator("#exact").is_checked() and page.locator("#rows tr").count() == 1
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.locator("#trades button").first.click()
    assert not page.locator("#exact").is_checked()
    latest["coverage"] = "partial"
    page.goto(base + "/langleytrades/?q=GENERAL+CONTRACTOR&exact=1")
    page.wait_for_selector("#rows tr")
    assert "Partial file" in page.locator("#finding").inner_text()
    page.locator("#change").select_option("appeared")
    assert "Comparison unavailable" in page.locator("#table-caption").inner_text()
    assert page.locator("#rows tr").count() == 0
    page.close()


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "langleytrades")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"))
                page = browser.new_page(viewport={"width": 1280, "height": 1000})
                base = f"http://127.0.0.1:{server.server_port}"
                page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
                page.route("https://tiles.openfreemap.org/styles/positron", lambda route: route.fulfill(
                    json={"version": 8, "sources": {}, "layers": []}))
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/langleytrades/")
                page.wait_for_function("() => document.querySelector('#finding').textContent.includes('licence listing')")
                page.wait_for_function("() => document.querySelector('#map canvas')")
                assert "restaurant" in page.locator("#finding").inner_text().lower()
                page.locator("#query").fill("roofing")
                page.wait_for_function("() => document.querySelector('#rows').textContent.toLowerCase().includes('roof')")
                page.locator("#query").fill('<img src=x onerror="alert(1)">')
                html = page.locator("#finding").inner_html()
                assert "<img" not in html
                assert page.locator('img[src="x"]').count() == 0
                page.locator("#query").fill("restaurant")
                page.screenshot(path=str(screenshots / "desktop.png"), full_page=True)
                page.locator('a[href*="exact=1"]').click()
                page.locator('#share').wait_for()
                assert page.locator("#exact").is_checked()
                for width in (320, 390, 1280):
                    page.set_viewport_size({"width": width, "height": 844})
                    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                    filename = "mobile.png" if width == 390 else f"trade-{width}.png"
                    page.screenshot(path=str(screenshots / filename))
                assert not errors, errors
                check_exact_trade(browser, base)
                check_popup(browser, base, screenshots)
                browser.close()
            print("Browser checks passed for search, exact trade, file comparisons, shared links and mobile layout")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
