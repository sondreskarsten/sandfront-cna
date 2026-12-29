"""Run node tests/playtest-positions.mjs <new folder>, then
python theatre3d/test-playtest-notes.py <folder> <capture folder> [Sandfront-3D.html].
"""
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

SAVES, OUT = map(Path, sys.argv[1:3])
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else Path(__file__).resolve().parents[1] / "Sandfront-3D.html"
FLAGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def exercise(page, case, errors):
    ui = page.get_by_test_id
    original = (SAVES / (case + ".json")).read_text(encoding="utf8")

    def saved():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    def unchanged():
        assert saved() == original, f"Inspection changed {case}"
        assert not errors, errors

    def snap(step):
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        page.screenshot(path=OUT / f"{case}-{step}.png")

    def confirm(button):
        unchanged()
        button.click()
        page.wait_for_function("s => localStorage.getItem('cna:autosave') !== s", arg=original)
        expected = (SAVES / (case + "-done.json")).read_text(encoding="utf8")
        assert saved() == expected, f"{case} differs from issuing the same order directly"
        assert not errors, errors

    try:
        page.get_by_label("Load a save", exact=True).set_input_files(SAVES / (case + ".json"))
        expect(page.locator(".sf3-perspective canvas.sf3-surface")).to_be_visible(timeout=90000)
        page.wait_for_function("s => localStorage.getItem('cna:autosave') === s", arg=original)
        unchanged()
        if case in ("guards", "tank"):
            origin = "C3821" if case == "guards" else "C3620"
            search = page.get_by_label("Go to hex")
            search.fill(origin)
            search.press("Enter")
            expect(ui("stack-panel").locator(".hex").first).to_have_text(origin)
            # The unit counter lies above the base hex and receives the click.
            box = page.locator(f'.base .hexes [data-hex="{origin}"]').bounding_box()
            x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            hit = page.evaluate("([x,y]) => document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x, y])
            assert hit == origin, (origin, hit)
            page.mouse.click(x, y)
            expect(ui("stack-panel").locator("input.tick:checked")).to_have_count(1)
            expect(ui("stack-limit")).to_have_count(0)
            ui("sf3-plan").click()
            ui("sf3-choice").select_option("C3721")
            button = ui("sf3-confirm")
            expect(button).to_be_enabled()
            warning = page.locator("#sf3-draft [data-warning]")
            reason = "C3721 holds 7 SP, over the clear ceiling of 6 (§9.14)"
            if case == "guards":
                expect(warning).to_contain_text(reason)
                expect(warning).to_be_in_viewport(ratio=1)
            else:
                expect(warning).not_to_contain_text("SP")
                expect(warning).not_to_contain_text("9.14")
            snap("preview")
            confirm(button)
            expect(ui("stack-limit")).to_contain_text(reason)
            snap("after")
            return

        if case in ("attack", "defend", "sealed"):
            # The action must mount as soon as the sealed options arrive,
            # without an unrelated map selection to refresh the staff links.
            expect(ui("sealed-panel")).to_be_visible()
            expect(ui("role-actions")).to_contain_text("Review force assignments")
        if case == "attack":
            ui("reports").click()
            ui("reader").locator('[data-duty="logistics"]').click()
            goals = ui("staff-objectives")
            goals.locator("summary").click()
            expect(goals).to_contain_text("Alexandria or Cairo")
            expect(goals.locator("button[data-goal]")).to_have_count(3)
            ui("reports").click()
            unchanged()
        ui("suggest").click()
        menu = page.locator(".sf-advice")
        scope = ui("assignment-scope")
        if case.startswith("patrol"):
            expect(scope).to_have_count(0)
            first = menu.locator('[data-suggestion="patrol-0"]')
            expect(first).to_contain_text("2 fuel, 1 ammo")
            if case == "patrol-cw":
                expect(first).to_contain_text("11th Hussars")
                expect(first).to_contain_text("sends 1 of 6 TOE")
                expect(first).not_to_contain_text("at risk")
            else:
                second = menu.locator('[data-suggestion="patrol-1"]')
                expect(first).to_contain_text("201st Bersaglieri Mitrg Coy")
                expect(second).to_contain_text("Aresca (1st) Regt HQ")
                for order in (first, second):
                    expect(order).to_contain_text("sends 1 of 1 TOE (last TOE at risk)")
            menu.scroll_into_view_if_needed()
            snap("choices")
            confirm(first)
            return

        panel = ui("sealed-panel")
        editor = ui("assignment-editor")
        direct = menu.locator('[data-suggestion="commit"]')
        edit = menu.locator('[data-edit-assignments="commit"]')
        cancel = editor.get_by_role("button", name="Cancel edits")
        seal = panel.locator('[data-order="assign-forces"]')
        places = scope.first.locator(".places")
        expect(edit).to_have_text("Edit assignments")
        for action in (direct, edit):
            bounds = action.bounding_box()
            assert bounds["y"] + bounds["height"] <= places.bounding_box()["y"], "proposal after locations"

        if case == "attack":
            expect(scope.first).to_contain_text("3 units across 2 targets")
            tank = panel.locator('[data-unit="unit:cw:1-rtr"]')
            points = tank.locator("[data-points]")
            # A prior manual order survives inspecting and cancelling a proposal.
            tank.locator('[data-add-role="unit:cw:1-rtr:close-assault"]').click()
            points.fill("2")
            for attempt in range(2):
                edit.click()
                expect(cancel).to_be_focused()
                expect(ui("pending").locator("h2").first).to_have_text("Draft force assignment · Commonwealth")
                expect(panel.locator(".who")).to_contain_text("Seal to submit")
                expect(direct).to_be_disabled()
                expect(menu.locator('[id^="assignment-risk-"]')).to_have_count(0)
                expect(seal).to_be_in_viewport(ratio=1)
                expect(panel.locator("[data-role]")).to_have_count(3)
                expect(points).to_have_value("7")
                expect(tank.locator("[data-target]")).to_have_value("C3419")
                panel.get_by_role("button", name="Locate C3019 · 1 in draft").click()
                expect(ui("duty-site")).to_have_attribute("data-location", "C3019")
                unchanged()
                if attempt == 0:
                    snap("draft")
                panel.get_by_role("button", name="Remove C3019").click()
                expect(editor).to_contain_text("2 units across 1 target")
                expect(panel.locator("[data-role]")).to_have_count(2)
                expect(panel.locator('[data-unit="unit:cw:11-hus"] [data-role]')).to_have_count(0)
                points.fill("4")
                expect(tank.locator("[data-committed]")).to_contain_text("4 of 7 committed")
                # The combined quote is for the maximum assault, not the entered four.
                expect(tank.locator("[data-ammo]")).to_have_text("7 assault points cost 14 ammunition")
                unchanged()
                if attempt == 0:
                    cancel.click()
                    expect(editor).to_have_count(0)
                    expect(direct).to_be_enabled()
                    expect(panel.locator("[data-role]")).to_have_count(1)
                    expect(points).to_have_value("2")
                    unchanged()
            ui("resume-assignments").click()
            expect(cancel).to_be_focused()
            expect(points).to_have_value("4")
            snap("edited")
            confirm(seal)
            expect(editor).to_have_count(0)
            expect(ui("resume-assignments")).to_have_count(0)
            expect(scope).to_have_count(0)
            expect(ui("duty-site")).to_have_count(0)
            return

        expect(scope).to_have_count(2)
        expect(scope.first).to_contain_text("122 units across 20 positions")
        expect(scope.first).to_contain_text("Enemy attacks are still sealed")
        expect(scope.last).to_contain_text("7 units across 7 positions")
        sites = places.get_by_role("button")
        expect(sites).to_have_count(20)
        labels = [site.get_attribute("aria-label") for site in sites.all()]
        assert len({label.split()[1] for label in labels}) == 20
        assert sum(int(label.split()[-2]) for label in labels) == 122
        advice = menu.inner_text()
        scope.first.get_by_role("button", name="Locate C4807 · 14 assigned").click()
        expect(ui("duty-site")).to_have_attribute("data-location", "C4807")
        expect(scope.first).to_be_visible()
        scope.first.scroll_into_view_if_needed()
        unchanged()
        snap("locations")
        edit.click()
        expect(editor).to_contain_text("122 units across 20 positions")
        expect(panel.locator("[data-target]")).to_have_count(0)
        expect(direct).to_be_disabled()
        panel.get_by_role("button", name="Remove C4807").click()
        expect(editor).to_contain_text("108 units across 19 positions")
        expect(panel.locator("[data-role]")).to_have_count(108)
        battalion = panel.locator('[data-unit="unit:it:1-saharan-libyan-bn"] [data-points]')
        expect(battalion).to_have_value("5")
        battalion.fill("3")
        draft = panel.inner_text(), panel.locator("[data-points]").evaluate_all("inputs => inputs.map(i => i.value)")
        unchanged()
        snap("reply")
        if case == "defend":
            cancel.click()
            expect(panel.locator("[data-role]")).to_have_count(0)
            confirm(direct)
            expect(scope).to_have_count(0)
            expect(ui("duty-site")).to_have_count(0)
        else:
            confirm(seal)
            expect(editor).to_have_count(0)
        return advice, draft
    except Exception:
        snap("error")
        print(case, errors, flush=True)
        raise


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    expect.set_options(timeout=15000)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=FLAGS)
        page = browser.new_page(offline=True, viewport={"width": 1280, "height": 720})
        page.set_default_timeout(30000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BUILD.as_uri())
        results = {}
        for case in ("guards", "tank", "attack", "defend", "sealed", "patrol-cw", "patrol-axis"):
            results[case] = exercise(page, case, errors)
            print("PASS", case, flush=True)
        assert results["defend"] == results["sealed"], "Defender advice depends on the sealed CW order"
        print("PASS identical defence advice and drafts with and without a sealed attack")
        page.close()
        browser.close()
