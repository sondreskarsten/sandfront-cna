"""Check actual truck offers in an offline Combined position.
Pass a save produced by test-supply-orders.mjs and an optional proof folder.
"""
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SAVE = Path(sys.argv[1])
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True,args=ARGS)
    page = browser.new_page(offline=True,viewport=dict(width=1280,height=720),has_touch=True)
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    test = page.get_by_test_id
    page.goto((ROOT/'Sandfront-3D.html').as_uri())
    saved = lambda: page.evaluate("localStorage.getItem('cna:autosave')")

    def snap(name):
        if OUT:
            page.wait_for_timeout(550)
            page.screenshot(path=str(OUT/(name+'.png')))

    page.get_by_label('Load a save').set_input_files(SAVE)
    expect(test('sf3-plan')).to_contain_text('Supply',timeout=60000)
    before = saved()
    assert before
    test('sf3-plan').click()
    site, orders, draft = test('sf3-supply-site'),test('sf3-choice'),page.locator('#sf3-draft')
    site.select_option('C4120')
    expect(draft).to_contain_text('No truck delivery to C4120')
    expect(site.locator('option:checked')).to_contain_text('6 dry')
    expect(test('sf3-confirm')).to_be_disabled()
    snap('no-delivery')
    site.select_option('D3332')
    expect(orders.locator('[value=run-T61-D3332-water]')).to_contain_text('from D3329')
    expect(orders.locator('[value=run-T49-D3332-water]')).to_contain_text('from D2831')
    snap('two-depots')
    site.select_option('D2831')
    expect(draft).to_contain_text('188 water')
    expect(orders.locator('[value=run-T49-D3031-water]')).to_contain_text('to D3031')
    expect(page.locator('.sf3-orders-marks > .related[data-site=D3031]')).to_have_count(1)
    snap('origin')
    site.select_option('D3031')
    expect(site.locator('option:checked')).to_contain_text('1 dry')
    expect(orders.locator('[value=run-T54-D3031-water]')).to_contain_text('from D2831')
    expect(orders.locator('[value=run-T49-D3031-water]')).to_contain_text('from D2831')
    expect(page.locator('.sf3-orders-marks > .related[data-site=D2831]')).to_have_count(1)
    snap('recipient')
    orders.select_option('run-T49-D3031-water')
    expect(draft).to_contain_text('Send 4 water')
    expect(draft).to_contain_text('Units draw cargo separately')
    expect(draft).to_contain_text('4 CP · 1 fuel · 1 water')
    expect(test('sf3-confirm')).to_be_enabled()
    snap('cargo')
    draft.locator('[data-endpoint=D2831]').click()
    expect(page.locator('.chosen.source[data-site=D2831]')).to_have_count(1)
    test('sf3-all').click()
    expect(site).to_have_value('D3031')
    test('sf3-cancel').click()
    assert before == saved()
    page.set_viewport_size(dict(width=390,height=844))
    test('sf3-plan').tap()
    site.select_option('D3031')
    page.wait_for_timeout(500)
    polygon = page.locator('.hexes [data-hex=D3031]').bounding_box()
    site.select_option('')
    page.touchscreen.tap(polygon['x']+polygon['width']/2,polygon['y']+polygon['height']/2)
    expect(site).to_have_value('D3031')
    snap('recipient-phone')
    orders.select_option('run-T49-D3031-water')
    snap('cargo-phone')
    assert before == saved()
    test('sf3-confirm').tap()
    expect(draft).to_be_hidden()
    expect(test('log')).to_contain_text('D2831 → D3031')
    assert before != saved()
    test('sf3-plan').tap()
    site.select_option('D2831')
    expect(draft).to_contain_text('183 water')
    snap('paid-phone')
    test('sf3-cancel').tap()
    page.get_by_label('Load a save').set_input_files(ROOT/'theatre3d'/'service-fleet.json')
    expect(test('sf3-plan')).to_be_hidden()
    expect(site.locator('option')).to_have_count(0)
    expect(draft).not_to_contain_text('D2831')
    assert not errors, errors
    page.close()
    browser.close()
print('PASS price, both ends, absent offer, cancellation, issued delivery and actor switch')
