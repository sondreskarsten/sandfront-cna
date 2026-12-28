"""RAIL_SAVES=<folder> node --test theatre3d/test-rail-orders.mjs
Then python theatre3d/test-rail-orders.py <folder> <built HTML> [capture folder] [--freight-only].
"""
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright, expect

saves, html = map(Path, sys.argv[1:3])
out = Path(sys.argv[3]) if len(sys.argv) > 3 else None
args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def exercise(browser, start):
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.set_default_timeout(25000)
    page.goto(html.resolve().as_uri())
    test = page.get_by_test_id
    draft, options, confirm = page.locator('#sf3-draft'), test('sf3-choice'), test('sf3-confirm')
    marks = page.locator('.sf3-orders-marks')
    ride = 'train-unit:de:200-pi-bn-D3605'

    def check(name):
        expected = (saves/(name+'.json')).read_text(encoding='utf8')
        actual = page.evaluate("localStorage.getItem('cna:autosave')")
        assert actual == expected, 'Unexpected save after '+name

    def snap(name):
        if out:
            page.wait_for_timeout(550)
            page.screenshot(path=str(out/(name+'.png')))

    def plan():
        expect(test('sf3-plan')).to_contain_text('Rail')
        test('sf3-plan').click()
        if test('sf3-all').is_visible():
            test('sf3-all').click()

    def hit(site):
        box = page.locator(f'.base .hexes [data-hex="{site}"]').bounding_box()
        page.mouse.click(box['x']+box['width']/2, box['y']+box['height']/2)

    def issue(name):
        confirm.click()
        expect(draft).to_be_hidden()
        expect(page.locator('.rail-delta')).to_have_count(0)
        check(name)

    page.get_by_label('Load a save').set_input_files(saves/(start+'.json'))
    plan()
    expect(page.locator('.sf3-perspective')).to_be_visible()
    check(start)
    if start == 'start':
        snap('stations')
        hit('D3602')
        expect(draft.locator('[data-hint]')).to_contain_text('D3602')
        expect(options.locator(f'option[value="{ride}"]')).to_have_count(0)
        options.select_option('rail-trucks-T56-D3603')
        expect(draft).to_contain_text('9 light trucks')
        expect(confirm).to_be_enabled()
        snap('trucks')
        options.select_option('rail-D3602-D3603-ammo')
        expect(draft).to_contain_text('200 of 900 tons')
        expect(marks.locator('.source')).to_have_attribute('data-site','D3602')
        expect(marks.locator('.destination')).to_have_attribute('data-site','D3603')
        expect(page.locator('.rail-delta')).to_have_text(['−50 ammo','+50 ammo'])
        expect(page.locator('aside.side')).to_have_attribute('inert','')
        for station in ['D3602','D3603','D3602']:
            draft.locator(f'[data-endpoint="{station}"]').click()
            page.wait_for_function("""h=>{
              const box=document.querySelector('.sf3-orders-marks .chosen[data-site="'+h+'"]').getBoundingClientRect()
              const map=document.querySelector('svg.map').getBoundingClientRect()
              return Math.abs(box.left+box.width/2-(map.left+map.width/2))<6
            }""",arg=station)
            expect(options).to_have_value('rail-D3602-D3603-ammo')
        snap('freight')
        for perspective in ['false','true']:
            test('sf3-camera').click()
            expect(test('sf3-camera')).to_have_attribute('aria-pressed',perspective)
            page.wait_for_function('''() => {
              const labels=Array.from(document.querySelectorAll('.rail-delta'))
              return labels.every(label=>{
                const anchor=document.querySelector('.sf3-orders-marks .chosen[data-site="'+label.dataset.site+'"]')
                const a=anchor.getBoundingClientRect(),b=label.getBoundingClientRect()
                return b.width>0 && Math.abs(a.top-b.bottom-4)<3 && b.left<a.right && b.right>a.left
              }) && labels[0].getBoundingClientRect().right<labels[1].getBoundingClientRect().left
            }''')
            if perspective=='false':
                snap('overhead')
        check(start)
        hit('D3603')  # occupied station
        expect(draft.locator('[data-hint]')).to_contain_text('D3603')
        expect(confirm).to_be_disabled()
        page.keyboard.press('Escape')
        expect(draft).to_be_hidden()
        check(start)
        plan()
        options.select_option('rail-D3602-D3603-ammo')
        issue('sent')
        plan()
        expect(options.locator('option[value="rail-D3603-D3602-stores"]')).to_have_count(1)
        expect(options.locator('option[value="rail-D3602-D3603-fuel"]')).to_have_count(0)
        expect(options.locator('option[value^="train-"]')).to_have_count(1)
        snap('return')
    else:
        expect(options.locator(f'option[value="{ride}"]')).to_have_count(0)
        options.select_option('rolling-stock-D3602')
        expect(draft).to_contain_text('250 stores and 100 fuel')
        snap('purchase')
        issue('bought')
        plan()
        hit('D3605')
        expect(options).to_have_value(ride)
        expect(confirm).to_have_text('Send troops')
        expect(draft).to_contain_text('200th Pioneer Bn')
        expect(page.locator('.rail-delta')).to_have_text(['−1 unit','+1 unit'])
        snap('train')
        check('bought')
        issue('rode')
    assert not errors, errors
    page.close()
    print('PASS', start, flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=args)
    exercise(browser,'start')
    if '--freight-only' not in sys.argv:
        exercise(browser,'low')
    browser.close()
