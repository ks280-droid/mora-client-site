"""Run from project root with Chrome and uv run --with playwright --with pymupdf python tests/site.py."""
from pathlib import Path
from urllib.parse import urlparse

import pymupdf
from playwright.sync_api import sync_playwright, expect


def run(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    errors = []
    failures = set()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda d: d.accept())

    # Serve the checkout in memory. Block and record any upload or outside request.
    def serve(route):
        request = route.request
        url = urlparse(request.url)
        file = Path(url.path.lstrip("/"))
        if url.hostname != "mora.test" or request.method != "GET" or ".." in file.parts:
            errors.append("Unexpected request " + request.method + " " + url.path)
            route.abort()
        elif file.name in failures:
            route.fulfill(status=503)
        elif file.is_file():
            route.fulfill(path=file)
        else:
            errors.append("Missing " + str(file))
            route.fulfill(status=404)

    page.route("**/*", serve)
    page.set_default_timeout(6000)
    at = page.locator

    def visit(path):
        page.goto("https://mora.test/" + path)
        page.wait_for_load_state("networkidle")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), path

    def check_floating_request():
        button = at(".smt-float")
        expect(button).to_have_text("Request my usage data")
        expect(button).to_be_in_viewport(ratio=1)
        initial = button.bounding_box()
        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        page.wait_for_function("scrollY + innerHeight >= document.body.scrollHeight - 1")
        assert button.bounding_box() == initial
        assert 44 <= initial["height"] <= 64
        assert at("footer p").last.bounding_box()["y"] + at("footer p").last.bounding_box()["height"] < initial["y"]
        button.click()
        expect(at("#smtForm")).to_be_visible()
        expect(button).to_be_hidden()
        page.keyboard.press("Escape")
        expect(button).to_be_focused()

    pages = ["index", "market", "analyze", "services", "contact", "methodology", "how-it-works"]
    for width in [320, 1366]:
        page.set_viewport_size({"width": width, "height": 740})
        for name in pages:
            visit(name + ".html")
            check_floating_request()

    visit("analyze.html#sample")
    expect(at("#top")).to_contain_text("$2,054")
    with page.expect_download() as download:
        page.click("#pdf")
    with pymupdf.open(download.value.path(), filetype="pdf") as pdf:
        assert len(pdf) == 2 and "$2,054" in pdf[0].get_text()
        assert "About these estimates" in pdf[1].get_text()
    at("#share").press("ArrowRight")
    expect(at("#top")).to_contain_text("25%")
    page.click("#clear")
    expect(at("#results")).to_be_empty()

    def upload(csv):
        page.set_input_files("#file", dict(name="test.csv", mimeType="text/csv", buffer=csv.encode()))

    upload("date,start_time,kwh\n2026-01-01,12:03,5")
    expect(at("#status")).to_contain_text("15-minute")
    upload("date,start_time,kwh\n2023-12-31,23:45,9999\n2024-01-01,00:00,2\n2024-01-01,00:15,1")
    page.select_option("#zone", "LZ_NORTH")
    page.click("#go")
    expect(at("#peak")).to_contain_text("8 kW")
    expect(at("#notes")).to_contain_text("outside")
    page.click("#clear")

    # Exercise the same two-meter workbook through both supported Excel encodings.
    page.evaluate("RS.parse.script('vendor/xlsx.full.min.js')")
    for ext in ["xls", "xlsx"]:
        content = page.evaluate("""ext => {
            const book = XLSX.utils.book_new();
            const rows = [['esiid','date','start_time','kwh']];
            for (const [id,kwh] of [['10443720000000001',2],['10443720000000002',3]]) {
                for (const minute of ['00','15','30','45']) rows.push([id,'2026-01-01','08:'+minute,kwh]);
            }
            XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Usage');
            return Array.from(new Uint8Array(XLSX.write(book,{bookType:ext,type:'array'})));
        }""", ext)
        page.set_input_files("#file", dict(name="meters."+ext, mimeType="application/octet-stream", buffer=bytes(content)))
        page.click("#go")
        expect(at("#peak")).to_contain_text("20 kW")
        page.select_option("#view", "1")
        expect(at("#peak")).to_contain_text("8 kW")
        page.click("#clear")

    for name in pages:
        page.set_viewport_size({"width": 375, "height": 812})
        visit(name + ".html")
        expect(at("h1")).to_be_visible()
        page.click("#menu")
        expect(at("#menu")).to_have_attribute("aria-expanded", "true")
        page.keyboard.press("Escape")
        expect(at("#menu")).to_have_attribute("aria-expanded", "false")
        for href in at('a[href]').evaluate_all("links => links.map(a => a.getAttribute('href'))"):
            url = urlparse(href)
            if not url.scheme and url.path:
                assert Path(url.path).is_file(), href

    visit("market.html")
    page.select_option("#daZone", "LZ_WEST")
    expect(at("#daTake")).to_contain_text("West")
    page.select_option("#daSpan", "monthly")
    expect(at("#daTake")).to_contain_text("months")
    page.select_option("#heatSpan", "all")
    expect(at("#heat")).to_contain_text("%")
    failures.update(["market.json", "risk.json"])
    page.reload()
    expect(at("#heatText")).to_contain_text("unavailable")
    expect(at(".asof")).to_contain_text("unavailable")
    failures.clear()

    for width in [320, 390, 1366]:
        page.set_viewport_size({"width": width, "height": 740})
        visit("index.html")
        primary = at(".cover .actions .btn").first
        expect(primary).to_have_text("Request my usage data")
        expect(primary).to_be_in_viewport(ratio=1)
        primary.click()
        expect(at("#smtForm")).to_be_visible()
        page.keyboard.press("Escape")
        expect(primary).to_be_focused()

    visit("index.html#smt")
    page.click("#smtSend")
    expect(at("#smt-name")).to_have_attribute("aria-invalid", "true")
    for key, value in dict(fullName="Example", email="test@example.org", retailProvider="Test",
                           esiId="01234567890123456", meterNumber="A123").items():
        at(f'dialog [name="{key}"]').fill(value)
    page.check("#smt-consent")
    page.click("#smtAdd")
    at("[name=esiId]").last.fill("01234567890123456")
    at("[name=meterNumber]").last.fill("B123")
    page.click("#smtSend")
    expect(at("[name=esiId]").last).to_have_attribute("aria-invalid", "true")
    at("[name=esiId]").last.fill("12345678901234567")
    page.click("#smtSend")
    assert "B123" in page.input_value("#smtText")
    assert "01234567890123456" not in page.get_by_text("Open email", exact=True).get_attribute("href")
    # Stub clipboard writes to avoid changing the tester's system clipboard.
    page.evaluate("navigator.clipboard.writeText = async text => {window.copied = text}")
    page.click("#smtCopy")
    expect(at("#smtCopied")).to_contain_text("Copied")
    assert page.evaluate("window.copied") == page.input_value("#smtText")
    page.click("#smtEdit")
    expect(at("#smt-name")).to_have_value("Example")
    page.keyboard.press("Escape")
    page.click("[data-smt-open]")
    expect(at("#smt-name")).to_have_value("")
    assert not errors, errors
    print("Site checks passed")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        run(playwright.chromium.launch(channel="chrome"))
