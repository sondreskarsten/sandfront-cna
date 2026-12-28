"""Optional HQ release using the packaged desktop client and a real map placement.

Run python theatre3d/test-attached-trucks.py [capture-directory] [Sandfront-3D.html].
"""

import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / "Sandfront-3D.html"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
HQ = "unit:it:1st-ccnn-div-hq"
SUPPLY = "supply:axis:16"
SITE = "C4218"


def capture(page, step):
    if OUT:
        page.screenshot(path=OUT / f"hq-{step}.png")


def saved(page):
    return json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))


def exposed(button):
    expect(button).to_be_enabled()
    button.scroll_into_view_if_needed()
    assert button.evaluate("""el => {
        const {left,right,top,bottom}=el.getBoundingClientRect()
        return [left+6,right-6].every(x=>[top+5,bottom-5].every(y=>
            el.contains(document.elementFromPoint(x,y))))
    }"""), button


def stock(page, medium, heavy, held):
    state = saved(page)
    assert state["attached_trucks"]["axis"][HQ] == {"light": 10, "medium": medium, "heavy": heavy}
    convoy = state["supply_convoys"]["axis"][0]
    assert convoy["hex"] == SITE
    assert convoy["trucks"] == {
        "light": 1,
        "medium": 25 - medium - min(held, 25),
        "heavy": 10 - heavy - max(0, held - 25),
    }
    assert state["pieces"][SUPPLY].get("motorised", 0) == held
    return state


def exercise(page):
    ui = page.get_by_test_id
    option = ui("attached-trucks")
    expect(option).to_have_count(0)
    ui("land-only").click()
    expect(option).not_to_be_checked()
    ui("scenario").select_option("rommels-arrival")
    expect(option).to_have_count(0)
    ui("scenario").select_option("grazianis-offensive")
    ui("seed").fill("53")
    option.check()
    exposed(ui("new-game"))
    capture(page, "opening")
    ui("new-game").click()
    expect(page.locator(".sf3-perspective canvas.sf3-surface")).to_be_visible(timeout=90000)
    ui("stage-trucks").click()
    original = saved(page)
    site = page.locator(f'[data-testid=stage-at-hq][data-hex="{SITE}"]')
    exposed(site)
    site.click()
    card = ui("starting-stores")
    expect(card).to_contain_text("25 medium and 10 heavy")
    expect(card).to_contain_text("1 staged")
    expect(card).to_contain_text("Ready at " + SITE)
    assert saved(page) == original
    exposed(ui("commit-stores"))
    capture(page, "stage")
    ui("commit-stores").click()
    expect(card).to_have_count(0)
    placed = stock(page, 25, 10, 0)
    assert placed["log"][-1]["order"] == {
        "place-starting-trucks": {"pool": 2, "hex": SITE, "trucks": {"light": 1, "medium": 0, "heavy": 0}}
    }
    page.locator(f'[data-where=tray-axis] button[data-unit="{SUPPLY}"]').click()
    go = page.get_by_placeholder("go to hex")
    go.fill(SITE)
    go.press("Enter")
    target = page.locator(f'polygon.placement[data-hex="{SITE}"]')
    expect(target).to_be_visible()
    page.wait_for_timeout(550)
    box = target.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    assert (
        page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x, y])
        == SITE
    )
    capture(page, "placement")
    page.mouse.click(x, y)
    page.wait_for_function(
        """id=>JSON.parse(localStorage.getItem('cna:autosave')).pieces[id].location.hex==='C4218'""",
        arg=SUPPLY,
    )
    page.get_by_text("Auto-deploy remaining forces").click()
    expect(ui("clock")).to_contain_text("initiative", timeout=90000)
    expect(ui("find-hq-trucks")).to_have_count(0)
    page.locator('[data-order="declare-initiative"][data-side="axis"]').click()
    expect(ui("clock")).to_contain_text("organisation")
    release = ui("hq-release")
    if not release.count():
        find = ui("find-hq-trucks")
        expect(find).to_contain_text(SITE)
        exposed(find)
        find.click()
    expect(release).to_have_attribute("data-piece", HQ)
    expect(release.get_by_label("Medium · 25")).to_have_value("25")
    heavy = release.get_by_label("Heavy · 10")
    expect(heavy).to_have_value("5")
    give = release.locator('[data-order="release-attached-trucks"]')
    before = stock(page, 25, 10, 0)
    heavy.fill("11")
    expect(give).to_be_disabled()
    assert before == saved(page)
    heavy.fill("5")
    expect(release).to_contain_text("HQ keeps 5 transport points")
    assert release.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    exposed(give)
    capture(page, "release")
    give.click()
    expect(ui("find-supply-transport")).to_contain_text(SITE)
    after = stock(page, 0, 5, 0)
    assert after["log"][len(before["log"]) :] == [
        {
            "player": "axis",
            "order": {
                "release-attached-trucks": {
                    "piece": HQ,
                    "convoy": 1,
                    "trucks": {"light": 0, "medium": 25, "heavy": 5},
                }
            },
        }
    ]
    expect(release).to_contain_text("30 available")
    expect(give).not_to_be_visible()
    jump = ui("find-supply-transport")
    exposed(jump)
    capture(page, "released")
    release.locator(":scope > details > summary").click()
    expect(release.get_by_label("Heavy · 5")).to_be_visible()
    assert saved(page) == after
    page.reload()
    ui("continue").click()
    expect(ui("clock")).to_contain_text("organisation")
    assert after == saved(page)
    ui("find-supply-transport").click()
    assign = ui("supply-transport").locator('[data-order="assign-convoy"]')
    exposed(assign)
    capture(page, "assign")
    assign.click()
    held = page.locator(f'[data-testid=supply-transport-held][data-piece="{SUPPLY}"]')
    expect(held).to_contain_text("30/30")
    for other in ("supply:axis:17", "supply:axis:18"):
        expect(page.locator(f'[data-testid=supply-transport-held][data-piece="{other}"]')).to_contain_text(
            "0/30"
        )
    stock(page, 0, 5, 30)
    ui("phase-controls").locator('[data-order="pass"]').click()
    expect(page.locator(".sf-guide-title small")).to_have_text("Commonwealth · Human")
    for name in ("find-hq-trucks", "hq-release", "hq-truck-stock", "supply-transport-held"):
        expect(ui(name)).to_have_count(0)
    print(
        f"{SITE} staged 1 light, placed {SUPPLY}, released 25 medium + 5 heavy, reloaded, assigned 30 and changed sides."
    )


with sync_playwright() as pw:
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
    expect.set_options(timeout=12000)
    browser = pw.chromium.launch(channel="chrome", headless=True, args=ARGS)
    page = browser.new_page(offline=True, viewport={"width": 1366, "height": 768})
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    try:
        page.goto(BUILD.as_uri())
        exercise(page)
        assert not errors, errors
    except Exception:
        capture(page, "failed")
        print(errors)
        raise
    finally:
        browser.close()
