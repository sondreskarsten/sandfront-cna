"""ROMMEL_SAVES=<folder> node --test tests/rommel-return.mjs
Then python theatre3d/test-rommel-return.py <folder> <built HTML> [capture folder].
"""
from pathlib import Path
import json
import sys
from playwright.sync_api import expect, sync_playwright

saves, html = map(Path, sys.argv[1:3])
out = Path(sys.argv[3]) if len(sys.argv) > 3 else None
args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def exercise(page):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(25000)
    expect.set_options(timeout=25000)
    page.goto(html.resolve().as_uri())
    test = page.get_by_test_id
    page.get_by_label('Load a save').set_input_files(saves/'away.json')
    panel = test('rommel-orders')
    expect(panel).to_contain_text('C3919')
    expect(page.locator('.sf3-perspective')).to_be_visible()
    locator = page.get_by_label('Go to hex')
    locator.fill('C4216')
    locator.press('Enter')
    site = page.locator('.base .hexes [data-hex="C4216"]')
    expect(site).to_be_in_viewport()
    box = site.bounding_box()
    page.mouse.click(box['x']+box['width']/2, box['y']+box['height']/2)
    choose = panel.locator('button[data-order="rommel-returns-to"]')
    expect(choose).to_contain_text('C4216')
    choose.scroll_into_view_if_needed()
    expect(choose).to_be_in_viewport()
    if out:
        out.mkdir(exist_ok=True, parents=True)
        page.screenshot(path=out/'rommel-select.png')
    choose.click()
    expect(panel).to_contain_text('C4216')
    expect(choose).to_have_count(0)
    page.wait_for_function("JSON.parse(localStorage.getItem('cna:autosave'))?.rommel_return_hex==='C4216'")
    saved = page.evaluate("localStorage.getItem('cna:autosave')")
    assert saved == (saves/'named.json').read_text(encoding='utf8'), 'Map and engine saves differ'
    assert json.loads(saved)['rule_reference']['rulings']['F136'] == 'B'
    if out:
        page.screenshot(path=out/'rommel-named.png')
    page.reload()
    test('continue').click()
    expect(test('rommel-orders')).to_contain_text('C4216')
    assert not errors, errors
    print('PASS 3D map selection, exact order state and saved Rommel destination')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=args)
        exercise(browser.new_page(offline=True, viewport=dict(width=1440, height=900)))
        browser.close()
