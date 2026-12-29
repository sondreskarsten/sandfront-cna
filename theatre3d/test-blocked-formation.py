"""Use a fresh save from test-blocked-formation.mjs, offline in the desktop build."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
flags = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=flags)
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(45000)
    expect.set_options(timeout=20000)
    page.goto((root / 'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    current = lambda: page.evaluate("localStorage.getItem('cna:autosave')")
    page.get_by_label('Load a save').set_input_files(source)
    expect(page.locator('.sf3-perspective canvas.sf3-surface')).to_be_visible()
    expect(test('next-formation')).to_be_enabled()
    before = current()
    assert before
    local = test('local-formation')
    hint = test('movement-obstacle')
    stack = test('stack-panel')
    expect(hint).to_have_count(0)

    def show(hex_id):
        goto = page.get_by_placeholder('go to hex')
        goto.fill(hex_id)
        goto.press('Enter')
        expect(stack.locator('.hex').first).to_have_text(hex_id)

    def capture(name):
        if out:
            out.mkdir(parents=True, exist_ok=True)
            page.wait_for_timeout(450)
            page.screenshot(path=out / (name + '.png'))

    show('C4807')
    page.wait_for_timeout(550)
    box = page.locator('.base .hexes [data-hex="C4807"]').bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    assert page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y]) == 'C4807'
    page.mouse.click(x, y)
    expect(stack.locator('input.tick:checked')).to_have_count(23)
    expect(hint).to_contain_text('1st Tobruk CD Arty Group cannot move on its own.')
    expect(local).to_have_attribute('data-unit', 'unit:it:31st-gaf-s-di-c-hq')
    expect(local).to_contain_text('Show routes for 31 GaF at C4807')
    expect(page.locator('polygon.reach')).to_have_count(0)
    capture('blocked')
    local.focus()
    page.keyboard.press('Enter')
    expect(hint).to_have_count(0)
    expect(test('next-formation')).to_be_focused()
    expect(stack.locator('input.tick:checked')).to_have_count(1)
    expect(stack.locator('li[data-unit="unit:it:31st-gaf-s-di-c-hq"] input.tick')).to_be_checked()
    expect(page.locator('polygon.reach').first).to_be_attached()
    expect(page.locator('.sf3-supply')).to_have_attribute('data-unit', 'unit:it:31st-gaf-s-di-c-hq')
    assert current() == before
    capture('mobile')
    test('sf3-plan').click()
    test('sf3-choice').select_option('C4806')
    expect(test('sf3-confirm')).to_be_enabled()
    test('sf3-cancel').click()
    page.keyboard.press('Escape')
    show('C0716')
    stack.locator('li[data-unit="unit:it:1-saharan-libyan-bn"] input.tick').check()
    expect(hint).to_contain_text('moves with Saharan Detachment HQ')
    expect(local).to_have_attribute('data-unit', 'unit:it:saharan-detachment-hq')
    local.click()
    expect(stack.locator('li[data-unit="unit:it:saharan-detachment-hq"] input.tick')).to_be_checked()
    expect(hint).to_have_count(0)
    assert current() == before
    assert not errors, errors
    print('PASS desktop battery and attached battalion, legal local leaders, unchanged autosave')
    browser.close()
