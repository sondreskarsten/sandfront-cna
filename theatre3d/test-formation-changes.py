"""Check optional transfers in the offline client using the controlled November position."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
FOOT, ART = 'unit:de:104-schutzen-regt-hq', 'unit:de:155-arty-regt-hq'
HQ = 'unit:de:21-pz-div-hq'


def trial(browser, width, height, first, second):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(30000)
    panel = page.get_by_test_id('formation-changes')

    def snapshot(name):
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.wait_for_timeout(500)
            page.screenshot(path=OUT / f'transfer-{width}-{name}.png')

    def save():
        return json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))

    def row(piece):
        return panel.locator(f'[data-transfer="{piece}"]')

    try:
        page.goto(BUILD.as_uri())
        page.get_by_label('Load a save').set_input_files(FIX / 'transfers.json')
        page.locator('.sf3-perspective').wait_for()
        expect(panel).to_be_visible()
        expect(panel.locator('[data-transfer]')).to_have_count(2)
        expect(row(ART)).to_contain_text('II/155')
        original = save()
        row(first).get_by_role('button', name='C4216', exact=False).click()
        expect(row(first).locator('[data-step="Attach"]')).to_be_visible()
        expect(row(first)).to_contain_text("2 CP each")
        card = page.locator('.sf3-supply')
        expect(card).to_have_attribute('data-unit', first)
        card.locator('[data-next]').click()
        expect(card).not_to_have_attribute('data-unit', first)
        row(first).get_by_role('button', name='C4216', exact=False).click()
        expect(card).to_have_attribute('data-unit', first)
        snapshot('available')
        assert save() == original
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        for i, piece in enumerate([first, second]):
            row(piece).locator('[data-step="Attach"]').click()
            confirm = row(piece).locator('[data-step="Transfer"]')
            expect(confirm).to_be_visible()
            assert save()['pieces'][piece].get('attached_to') == HQ
            assert save()['pieces'][piece].get('parent') != HQ
            if i == 0:
                expect(row(second).locator('[data-step="Attach"]')).to_have_count(0)
                expect(row(second)).to_contain_text("Confirm the other transfer")
                expect(row(first)).to_contain_text("permanent assignment")
                expect(card).to_have_attribute('data-unit', first)
                snapshot('attached')
            confirm.click()
            expect(row(piece)).to_have_count(0)
            state = save()['pieces']
            assert state[piece]['parent'] == HQ
            if piece == ART:
                assert 'unit:de:i-75-arty-bn' not in state and 'unit:de:ii-155-arty-bn' in state
            elif not i:
                assert 'unit:de:i-75-arty-bn' in state
        expect(panel).to_have_count(0)
        snapshot('transferred')
        assert not errors, errors
        print('PASS dated transfers', width, first)
    except Exception:
        snapshot('error')
        print('Panel', panel.all_text_contents(), 'errors', errors)
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    trial(browser, 1280, 720, ART, FOOT)
    trial(browser, 1440, 900, FOOT, ART)
    browser.close()
