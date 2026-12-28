"""Desktop fuel source check. Export the live games via SANDFRONT_FUEL_SAVES
and node --test tests/rules46-land-supply.mjs before running
python theatre3d/test-supply-fuel.py <games directory> [capture directory] [Sandfront-3D.html].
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
UNIT = "supply:axis:16"
SECOND = "supply:axis:17"


def exercise(browser, mode):
    page = browser.new_page(offline=True, viewport={"width": 1366, "height": 768})
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    test = page.get_by_test_id

    def capture(key):
        if OUT:
            page.screenshot(path=OUT / f"fuel-{mode}-{key}.png")

    def saved():
        return json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))

    def select_supply(piece):
        jump = page.get_by_placeholder("go to hex")
        jump.fill("C4218")
        jump.press("Enter")
        page.wait_for_timeout(550)
        site = page.locator('.base .hexes [data-hex="C4218"]')
        box = site.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.click(x, y)
        panel = test("stack-panel")
        expect(panel.locator(".hex")).to_have_text("C4218")
        for check in panel.locator("li[data-unit] input[type=checkbox]:checked").all()[::-1]:
            check.uncheck()
        unit = panel.locator(f'li[data-unit="{piece}"]')
        unit.get_by_role("checkbox").check()
        expect(test("sf3-plan")).to_be_enabled()

    try:
        page.goto(BUILD.as_uri())
        game = "legacy" if mode == "legacy" else "fresh"
        page.get_by_label("Load a save").set_input_files(GAMES / (game + ".json"))
        expect(page.locator(".sf3-perspective canvas.sf3-surface")).to_be_visible(timeout=90000)
        select_supply(UNIT)
        before = saved()
        payer = test("fuel-from")
        if mode == "legacy":
            expect(payer).to_have_count(0)
            expect(test("supply-move-fuel")).to_have_count(0)
        else:
            expect(test("supply-move-fuel")).to_contain_text("1 fuel from this hex")
            expect(payer.locator("option:checked")).to_have_text("automatic")
            expect(payer.locator("option")).to_have_text(
                ["automatic"] + [f"Supply {n} at C4218, fuel 50" for n in (16, 17, 18)]
            )
            if mode == "second":
                payer.select_option(SECOND)
            payer.scroll_into_view_if_needed()
            capture("payer")
        test("sf3-plan").click()
        test("sf3-choice").select_option("C4217")
        expect(test("sf3-confirm")).to_be_enabled()
        if mode != "legacy":
            draft = page.locator("#sf3-draft")
            expect(draft).to_contain_text("1 fuel")
            expect(draft).to_contain_text(
                "Supply 17 at C4218" if mode == "second" else "Draw 1 fuel automatically at C4218."
            )
        assert saved() == before
        capture("preview")
        test("sf3-confirm").click()
        page.wait_for_function(
            """id=>JSON.parse(localStorage.getItem('cna:autosave')).pieces[id].location.hex==='C4217'""",
            arg=UNIT,
        )
        after = saved()
        move = after["log"][-1]["order"]["move"]
        assert move["pieces"] == [UNIT] and move["path"] == ["C4217"]
        assert move.get("fuel_from") == (SECOND if mode == "second" else None)
        assert after["pieces"][UNIT]["load"]["fuel"] == (49 if mode == "automatic" else 50)
        assert after["pieces"][SECOND]["load"]["fuel"] == (49 if mode == "second" else 50)
        if mode == "second":
            select_supply(SECOND)
            expect(payer.locator("option")).to_have_count(3)
            payer.scroll_into_view_if_needed()
            capture("next")
            expect(payer.locator("option:checked")).to_have_text("automatic")
            assert saved() == after
        assert not errors, errors
        print(mode, "confirmed one hex with", move.get("fuel_from", "no manual payer"))
    except Exception:
        capture("failed")
        print(mode, errors)
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
    expect.set_options(timeout=16000)
    browser = pw.chromium.launch(channel="chrome", headless=True, args=ARGS)
    try:
        for case in ["second", "automatic", "legacy"]:
            exercise(browser, case)
    finally:
        browser.close()
