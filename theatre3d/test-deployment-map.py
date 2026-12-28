"""Exercise real deployment clicks in the offline combined campaign.
Usage: python theatre3d/test-deployment-map.py [capture-directory] [Sandfront-3D.html]
"""
import json
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright
from test_september import booking

ROOT = Path(__file__).resolve().parents[1]
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT/'Sandfront-3D.html'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def exercise(browser, width, height):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(BUILD.as_uri())
    test = page.get_by_test_id
    board = test('map')
    hq = 'unit:it:saharan-detachment-hq'
    bn = 'unit:it:1-saharan-libyan-bn'
    gun = 'unit:it:131st-artiglieri-bn'

    def saved():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    def camera():
        return board.get_attribute('viewBox')

    def capture(name):
        if OUT:
            page.screenshot(path=OUT/f'deploy-{width}-{name}.png')

    def pick(piece):
        page.locator(f'[data-where=tray-axis] button[data-unit="{piece}"]').click()

    def settled():
        page.wait_for_timeout(550)
        expect(board).to_have_attribute('data-scale', scale)

    def target(site):
        # A projected legal hex must be under the pointer, clear of the
        # inset, map tools and side panel. No forced clicks or direct orders.
        box = page.locator(f'polygon.placement[data-hex="{site}"]').bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
        actual = page.evaluate("([x,y]) => document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y])
        assert actual == site, (width, site, x, y, actual)
        return x, y

    test('combined').click()
    test('scenario').select_option('campaign-game')
    test('seed').fill('7')
    test('new-game').click()
    expect(page.locator('.sf3-perspective canvas.sf3-surface')).to_be_visible(timeout=90000)
    expect(test('setup')).to_contain_text('24 to place')
    expect(test('form-supply')).to_be_hidden()
    expect(test('equip-unit')).to_be_hidden()
    test('sf3-answer').click()
    original = saved()
    assert original
    scale = board.get_attribute('data-scale')
    opening = camera()
    pick(hq)
    expect(test('placement-count')).to_contain_text('37 hexes allowed')
    settled()
    capture('sites')
    target('C0716')
    assert saved() == original and opening != camera()

    # Offset the camera. Reselecting a counter in the same region must
    # respect the player's framing, even when the nominal centre differs.
    goto = page.get_by_placeholder('go to hex')
    goto.fill('C0717')
    goto.press('Enter')
    settled()
    offset = camera()
    assert offset != opening
    pick(bn)
    expect(test('setup')).to_contain_text('1 Saharan/Libyan Bn')
    settled()
    assert offset == camera() and saved() == original
    pick(hq)
    expect(test('setup')).to_contain_text('Saharan Detachment HQ')
    settled()
    assert offset == camera() and saved() == original
    page.mouse.click(*target('C0717'))
    expect(test('setup')).to_contain_text('23 to place')
    expect(test('setup')).to_contain_text('1 Saharan/Libyan Bn')
    settled()
    placed = saved()
    assert json.loads(placed)['pieces'][hq]['location'] == {'hex': 'C0717'}
    assert camera() == offset
    target('C0716')

    # The shared commander shortlist includes this visible option. Inspecting
    # it is free. Accepting it must place only that battalion, without panning.
    test('suggest').click()
    choice = page.locator('[data-suggestion="place-C0716"]')
    expect(choice).to_contain_text('1Sah/L')
    assert saved() == placed
    choice.click()
    expect(test('setup')).to_contain_text('22 to place')
    settled()
    both = saved()
    assert json.loads(both)['pieces'][bn]['location'] == {'hex': 'C0716'}
    assert camera() == offset

    # No radius anchor for this multi-sheet artillery choice. Exercise the
    # overhead projection and verify the next tray selection stays put.
    test('sf3-camera').click()
    expect(test('sf3-camera')).to_have_attribute('aria-pressed','false')
    settled()
    pick(gun)
    expect(test('placement-count')).to_contain_text('2858 hexes allowed')
    settled()
    center = page.locator('canvas.sf3-surface').bounding_box()
    x, y = center['x']+center['width']/2, center['y']+center['height']/2
    site = page.evaluate("([x,y]) => document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y])
    assert site and site[0] in 'AB', (width, site)
    target(site)
    capture('sheets')
    assert saved() == both
    auto_center = camera()
    page.mouse.click(*target(site))
    expect(test('setup')).to_contain_text('21 to place')
    expect(test('setup')).to_contain_text('147th Artiglieri Bn')
    settled()
    three = json.loads(saved())
    assert three['pieces'][gun]['location'] == {'hex': site}
    assert camera() == auto_center
    page.get_by_text('Auto-deploy remaining forces').click()
    expect(test('setup')).to_be_hidden(timeout=90000)
    settled()
    assert camera() == auto_center
    final = json.loads(saved())
    assert final['clock']['phase'] != 'set-up'
    booking(page, 'campaign-game')
    for piece in [hq,bn,gun]:
        assert final['pieces'][piece]['location'] == three['pieces'][piece]['location']
    assert not errors, errors
    print(f'{width}x{height}: C0717 map, C0716 suggestion, {site} overhead, auto-deploy retained placements')
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    exercise(browser, 1280, 720)
    exercise(browser, 1440, 900)
    browser.close()
