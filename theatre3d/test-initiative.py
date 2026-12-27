"""Check a deliberate choice to give the opposing side the first move."""
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None


def decide(browser, client, width, height):
    touch = width < 800
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height), has_touch=touch)
    page.set_default_timeout(90000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto((ROOT / client).as_uri())
    test = page.get_by_test_id
    test("seed").fill("7")
    test("land-only").click()
    test("deploy").click()
    card = test("initiative-choice")
    expect(card).to_be_visible(timeout=90000)
    expect(card).to_contain_text("Axis holds initiative")
    choice = page.locator('[data-order="declare-initiative"][data-side="cw"]')
    expect(choice).to_be_enabled()
    choice.scroll_into_view_if_needed()
    assert card.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    if OUT:
        page.screenshot(path=OUT / f"initiative-{width}.png")
    before = page.evaluate("localStorage.getItem('cna:autosave')")
    if touch:
        choice.tap()
    else:
        choice.press("Enter")
    expect(card).to_have_count(0, timeout=30000)
    log = test("log-entries")
    expect(log).to_contain_text("Commonwealth moves first as Player A.")
    expect(log).not_to_contain_text("declares itself")
    assert before and before != page.evaluate("localStorage.getItem('cna:autosave')")
    assert not errors, errors
    page.close()
    print("PASS", client, width, "Axis assigned the first move to Commonwealth")


with sync_playwright() as pw:
    chrome = pw.chromium.launch(channel="chrome", headless=True, args=[
        "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
    ])
    try:
        decide(chrome, "Sandfront.html", 1280, 720)
        decide(chrome, "Sandfront-3D.html", 390, 844)
    finally:
        chrome.close()
