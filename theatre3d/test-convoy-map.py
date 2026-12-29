"""Book on the live board. Nothing here edits a position or posts a synthetic order."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent.parent
output = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if output:
    output.mkdir(parents=True, exist_ok=True)


def exercise(browser):
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    test = page.get_by_test_id
    strip = test('lane-strip')

    def photo(name):
        if output:
            page.screenshot(path=output / (name + '.png'))

    def order(key):
        return strip.locator(f'[data-map-order="{key}"]')

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('cna:autosave')).sandfront")

    def mode(value):
        expect(strip).to_have_attribute('data-cargo', value)
        expect(strip).to_be_in_viewport(ratio=1)
        assert strip.evaluate("e=>e.scrollWidth<=e.clientWidth+1")

    try:
        page.goto((root / 'Sandfront-3D.html').as_uri())
        test('seed').fill('7')
        test('deploy').click()
        mode('split')
        expect(order('custom-1')).to_contain_text('10,000 t free')
        expect(order('custom-2')).to_contain_text('15,000 t free')
        before = state()
        strip.get_by_role('button', name='Locate Tobruk').click()
        assert state() == before
        assert strip.get_by_role('button', name='Locate Tripoli').count() == 0
        photo('opening')
        order('custom-1').focus()
        page.keyboard.press('Enter')
        mode('lane')
        expect(order('lane-1-2')).to_be_focused()
        expect(test('staff-pick')).to_have_count(0)
        expect(test('cargo-guide')).to_contain_text('Choose port')
        expect(test('support-end')).to_be_visible()
        test('cargo-guide').press('Enter')
        expect(order('lane-1-2')).to_be_focused()
        expect(order('lane-1-6')).to_contain_text('680')
        photo('ports')
        # Skip Locate Benghazi, book Benghazi, then Locate Tobruk.
        for _ in range(4):
            page.keyboard.press('Tab')
        expect(order('lane-1-6')).to_be_focused()
        page.keyboard.press('Enter')
        mode('stage')
        expect(order('stage-1-6-1')).to_be_focused()
        expect(test('cargo-guide')).to_contain_text('Choose stage')
        page.keyboard.press('Tab')
        expect(order('stage-1-6-2')).to_be_focused()
        page.keyboard.press('Enter')
        mode('load')
        load = strip.get_by_role('button', name='Load', exact=True)
        expect(load).to_be_disabled()
        qty = strip.get_by_label('Cargo and weight')
        expect(qty).to_be_focused()
        expect(test('cargo-guide')).to_contain_text('Choose cargo')
        ids = qty.locator('option').evaluate_all('opts => opts.map(o=>o.value)')
        for _ in range(ids.index('load-1-6-2-fuel-100')):
            page.keyboard.press('ArrowDown')
        expect(qty).to_have_value('load-1-6-2-fuel-100')
        assert not state()['convoys']['scheduled']['1']['orders']
        photo('quantity')
        page.keyboard.press('Tab')
        expect(load).to_be_focused()
        page.keyboard.press('Enter')
        expect(load).to_be_disabled()
        expect(qty).to_be_focused()
        expect(strip.get_by_role('status')).to_contain_text('100 fuel')
        photo('receipt')
        assert state()['convoys']['scheduled']['1']['orders'] == [
            dict(lane=6, stage=2, cargo=dict(fuel=100))]
        page.keyboard.press('Shift+Tab')
        page.keyboard.press('Shift+Tab')
        expect(strip.get_by_role('button', name='Back to shipping')).to_be_focused()
        page.keyboard.press('Enter')
        mode('split')
        expect(order('custom-1')).to_be_focused()
        expect(order('custom-1')).to_contain_text('9,987.5 t free')
        expect(strip.locator('[data-lane="6"]')).to_contain_text('T1 · stage 2')
        order('custom-2').click()
        mode('lane')
        order('lane-2-2').click()
        mode('stage')
        order('stage-2-2-1').click()
        mode('load')
        qty.select_option('load-2-2-1-fuel-1000')
        load.click()
        expect(load).to_be_disabled()
        strip.get_by_role('button', name='Back to shipping').click()
        mode('split')
        expect(strip.locator('[data-lane="2"]')).to_contain_text('T2 · stage 1')
        assert not state()['convoys']['sailing']
        photo('booked')
        before = state()
        page.reload()
        test('continue').click()
        mode('split')
        expect(order('custom-1')).to_contain_text('9,987.5 t free')
        assert state() == before
        test('support-end').click()
        expect(test('clock')).to_contain_text('Strategic air assignment')
        expect(strip.locator('[data-lane="6"]')).to_contain_text('planned for game-turn 1, stage 2')
        page.get_by_role('button', name='End strategic air assignment').click()
        expect(page.locator('.sf-guide-title small')).to_have_text('Commonwealth · Human')
        assert strip.locator('[data-map-order]').count() == 0
        expect(strip).to_be_hidden()
        expect(page.locator('main.board')).not_to_contain_text('Booked convoy')
        expect(page.locator('main.board')).not_to_contain_text('9,987.5')
        assert not errors, errors
        print('PASS both manifests from the desktop map, locate, keyboard, load, reload and private handover')
    except Exception:
        photo('error')
        print(errors)
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    expect.set_options(timeout=40000)
    chrome = pw.chromium.launch(channel='chrome',headless=True,args=[
        '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    exercise(chrome)
    chrome.close()
