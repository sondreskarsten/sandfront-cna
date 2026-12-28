"""Offline field movement exits on live Combined saves.
Set SOLO_FRICTION_SAVES to a new directory, run node --test tests/solo-friction.mjs, then
python theatre3d/test-movement-exits.py <save directory> [capture directory] [Sandfront-3D.html].
"""

import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GAMES = Path(sys.argv[1])
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / "Sandfront-3D.html"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def exercise(browser, name, order):
    page = browser.new_page(offline=True, viewport={"width": 1366, "height": 768})
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    test = page.get_by_test_id

    def capture(key):
        if OUT:
            page.screenshot(path=OUT / f"exit-{name}-{key}.png")

    def saved():
        return json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))

    try:
        page.goto(BUILD.as_uri())
        page.get_by_label("Load a save").set_input_files(GAMES / (name + ".json"))
        expect(page.locator(".sf3-perspective canvas.sf3-surface")).to_be_visible(timeout=90000)
        panel = test("phase-controls")
        finish = panel.locator('[data-order="end-segment"]')
        skip = panel.locator('[data-order="pass"]')
        expect(finish).to_be_enabled()
        before = saved()
        if name == "clear":
            expect(finish).to_have_text("Review reserves")
            expect(skip).to_have_text("Finish movement and combat")
        else:
            expect(finish).to_have_text("Continue to combat")
            expect(skip).to_have_count(0)
        button = skip if order == "pass" else finish
        # This is the arrival frame. A hidden button far below a long list
        # of demolition orders would still pass a normal Playwright click.
        expect(button).to_be_in_viewport(ratio=1)
        expect(page.locator(".sf-guide-title")).to_be_in_viewport()
        if name != "clear":
            assert finish.evaluate("""el=>{
                const [r,g,b] = getComputedStyle(el).backgroundColor.match(/[0-9]+/g).map(Number)
                return r > 200 && r > g && g > b
            }""")
        assert panel.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        assert saved() == before
        capture(order)
        raids = test("raids")
        options = raids.locator("[data-raid]")
        count = options.count()
        assert count > 0
        summary = raids.locator("summary")
        expect(summary).to_contain_text(f"{count} total")
        expect(options.first).to_be_hidden()
        summary.click()
        expect(options.first).to_be_visible()
        expect(options).to_have_count(count)
        summary.click()
        expect(options.first).to_be_hidden()
        assert saved() == before
        button.click()
        page.wait_for_function(
            """length=>JSON.parse(localStorage.getItem('cna:autosave')).log.length>length""",
            arg=len(before["log"]),
        )
        after = saved()
        assert len(after["log"]) == len(before["log"]) + 1
        assert after["log"][-1]["order"] == order
        if name == "clear":
            if order == "pass":
                assert after["clock"]["phase"] == "truck-convoy"
            else:
                assert after["clock"]["segment"] == "reserve-release"
                expect(finish).to_have_text("Move again")
                expect(skip).to_have_text("Finish movement and combat")
                capture("reserves")
        else:
            assert after["clock"]["segment"] != "movement"
        assert not errors, errors
        print(name, order, after["clock"]["phase"], after["clock"].get("segment"))
    except Exception:
        capture("failed")
        print(name, errors)
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
    expect.set_options(timeout=15000)
    browser = pw.chromium.launch(channel="chrome", headless=True, args=ARGS)
    try:
        for name in ["axis-contact", "cw-contact", "contact-hidden", "clear"]:
            exercise(browser, name, "end-segment")
        exercise(browser, "clear", "pass")
    finally:
        browser.close()
