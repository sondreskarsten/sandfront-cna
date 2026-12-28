"""Check movement navigation with a real deployed position, offline."""
from pathlib import Path
import sys, json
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
    expect.set_options(timeout=15000)
    page.goto((root/'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    current = lambda: page.evaluate("localStorage.getItem('cna:autosave')")
    page.get_by_label('Load a save').set_input_files(source)
    jump = test('next-formation')
    expect(jump).to_be_visible()
    expect(jump).to_be_enabled()
    before = current()
    raids = test('raids')
    raid_list = raids.locator('[data-raid]')
    count = raid_list.count()
    assert count > 0
    state = json.loads(before)
    units = []
    for i in range(4):
        expect(jump).to_be_enabled()
        piece = jump.get_attribute('data-unit')
        assert piece not in units, (piece, units)
        units.append(piece)
        origin = state['pieces'][piece]['location']['hex']
        expect(jump).to_contain_text(origin)
        if i == 1:
            page.keyboard.press('n')
        elif i >= 2:
            if i == 2:
                jump.focus()
            expect(jump).to_be_focused()
            page.keyboard.press('Enter')
        else:
            jump.click()
        expect(test('sf3-plan')).to_contain_text(origin)
        expect(jump).to_be_enabled()
        expect(jump).not_to_have_attribute('data-unit', piece)
        if i >= 2:
            expect(jump).to_be_focused()
        if i == 0:
            expect(raid_list.first).to_be_hidden()
            raids.locator('summary').click()
            expect(raid_list.first).to_be_visible()
            expect(raid_list).to_have_count(count)
            raids.locator('summary').click()
        assert current() == before
        if out and i == 1:
            out.mkdir(exist_ok=True, parents=True)
            page.wait_for_timeout(450)
            page.screenshot(path=out/'next-unit.png')
        expect(test('sf3-transit')).to_have_attribute('aria-pressed', 'false')
        expect(test('sf3-way')).to_be_hidden()
        expect(test('lane-strip')).to_be_hidden()
    test('sf3-transit').click()
    expect(test('sf3-way')).to_be_visible()
    expect(test('lane-strip')).to_be_visible()
    test('sf3-transit').click()
    expect(test('sf3-way')).to_be_hidden()
    test('sf3-plan').click()
    expect(jump).to_have_count(0)
    page.keyboard.press('n')
    expect(test('sf3-choice')).to_be_visible()
    assert current() == before
    test('sf3-cancel').click()
    expect(jump).to_be_visible()
    assert current() == before
    assert not errors, errors
    print('PASS navigation by click and keyboard, routes and save unchanged', units)
    browser.close()
