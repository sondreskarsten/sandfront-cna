"""Resume a real Crusader deployment and move Trieste after its two tank battalions."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
HQ = 'unit:it:101st-trieste-div-hq'
TANKS = ('unit:it:iiim-tank-bn', 'unit:it:liim-tank-bn')


def trial(browser, width, height):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(30000)

    def snapshot(name):
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / f'deployment-{width}-{name}.png')

    def save():
        return json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))

    def back(piece):
        return page.locator(f'li[data-unit="{piece}"] button[data-order="unplace"]')

    try:
        page.goto(BUILD.as_uri())
        page.get_by_label('Load a save').set_input_files(FIX / 'tanks135.json')
        page.locator('.sf3-perspective').wait_for()
        goto = page.get_by_placeholder('go to hex')
        goto.fill('B4432')
        goto.press('Enter')
        for piece in (HQ, *TANKS):
            expect(back(piece)).to_be_visible(timeout=15000)
        expect(page.locator('button[data-order="unplace"]')).to_have_count(3)
        for i, tank in enumerate(TANKS):
            before = save()
            assert len(before['log']) == 3 + i
            back(HQ).click()
            toast = page.get_by_test_id('toast')
            expect(toast).to_contain_text('§62.41')
            expect(toast).to_contain_text('B4432')
            expect(toast).not_to_contain_text('unit:')
            print(width, toast.inner_text(), flush=True)
            assert save() == before
            snapshot(f'blocked-{i}')
            toast.get_by_role('button', name='Dismiss').click()
            back(tank).click()
            expect(back(tank)).to_have_count(0)
            assert 'pending' in save()['pieces'][tank]['location']
        back(HQ).click()
        expect(back(HQ)).to_have_count(0)
        after = save()
        assert len(after['log']) == 6
        for piece in (HQ, *TANKS):
            assert 'pending' in after['pieces'][piece]['location']
        snapshot('returned')
        assert not errors, errors
        print(width, 'three placements recovered, two unchanged refusals, three successful returns')
    except Exception:
        snapshot('failed')
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    trial(browser, 1280, 720)
    trial(browser, 1440, 900)
    browser.close()
