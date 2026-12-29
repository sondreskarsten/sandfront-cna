"""Exercise both legs of a §9.35 split on a controlled Land position."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
save = Path(sys.argv[1])
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
before = json.loads(save.read_bytes())
pieces = before['pending']['forced-retreat']['pieces']

with sync_playwright() as pw:
    expect.set_options(timeout=30000)
    browser = pw.chromium.launch(channel='chrome', headless=True, args=[
        '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    page = browser.new_page(offline=True, viewport=dict(width=1280,height=720))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    test = page.get_by_test_id

    def current():
        return page.evaluate("JSON.parse(localStorage.getItem('cna:autosave'))")

    def snap(name):
        page.screenshot(path=out / (name+'.png'))

    try:
        page.goto((root / 'Sandfront-3D.html').as_uri())
        page.get_by_label('Load a save',exact=True).set_input_files(str(save))
        expect(test('retreat-detour')).to_contain_text('14 steps')
        test('suggest').click()
        split = page.locator('[data-suggestion="retreat-part-C3917"]')
        expect(split).to_contain_text('4 to C3917')
        expect(split).to_contain_text('4 can follow to C4118')
        expect(page.locator('[data-suggestion="retreat-C4807"]')).to_be_visible()
        assert current()['pending']==before['pending']
        snap('groups')
        split.press('Enter')
        expect(split).to_have_count(0)
        expect(test('retreat-detour')).to_have_count(0)
        halfway = current()
        assert len(halfway['pending']['forced-retreat']['pieces'])==4
        page.reload()
        test('continue').click()
        expect(test('retreat-order')).to_be_visible()
        assert current()['pending']==halfway['pending']
        test('suggest').click()
        second = page.locator('[data-suggestion="retreat-C4118"]')
        expect(second).to_be_visible()
        snap('remaining')
        second.click()
        expect(test('retreat-order')).to_have_count(0)
        finished = current()
        assert not finished.get('pending')
        assert sorted(finished['pieces'][p]['location']['hex'] for p in pieces)==['C3917']*4+['C4118']*4
        assert not errors, errors
        print('PASS detour, split, four still pending, reload, legal second group')
    except Exception:
        snap('failed')
        print(errors)
        raise
    finally:
        browser.close()
