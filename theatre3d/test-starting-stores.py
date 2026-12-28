"""Place starting stores on the offline 3D map, without loading a fixture.
Usage: python theatre3d/test-starting-stores.py [capture-directory] [Sandfront-3D.html]
"""
import json
from pathlib import Path
import re
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT/'Sandfront-3D.html'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def exercise(browser, width, height):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    page.set_default_timeout(45000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(BUILD.as_uri())
    test = page.get_by_test_id
    card, commit = test('starting-stores'), test('commit-stores')

    def saved():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    def capture(step):
        if OUT:
            page.screenshot(path=OUT/f'stores-{step}-{width}.png')

    def hit(site):
        # Real pointer hit on the perspective map. Check the projected centre
        # against the topmost element to catch camera drift and overlay clipping.
        box = page.locator(f'.base .hexes [data-hex="{site}"]').bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
        target = page.evaluate("([x,y]) => document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y])
        assert target == site, (site, x, y, target)
        page.mouse.click(x, y)
        expect(commit).to_contain_text(site)
        expect(test('sf3-camera')).to_have_attribute('aria-pressed', 'true')
        expect(test('map')).to_have_attribute('data-scale', scale)

    def exposed():
        # A viewport test alone misses overflow from the scrollable order rail.
        return commit.evaluate("""button => {
            const {left, right, top, bottom} = button.getBoundingClientRect()
            return [left+8,right-8].every(x => [top+4,bottom-4].every(y =>
                button.contains(document.elementFromPoint(x,y))))
        }""")

    test('seed').fill('7')
    test('land-only').click()
    page.get_by_text('Deploy manually', exact=True).click()
    expect(page.locator('.sf3-perspective canvas.sf3-surface')).to_be_visible(timeout=90000)
    expect(test('form-supply')).to_be_visible()
    before = saved()
    assert before
    test('form-supply').click()
    expect(card).to_contain_text('Libya')
    expect(card).to_contain_text('100 medium points')
    expect(card).to_contain_text('30 for supply')
    expect(card).to_contain_text('70 remain')
    expect(card).to_contain_text('Ready at C4807')
    search = page.get_by_placeholder('go to hex')
    search.fill('C4020')
    search.press('Enter')
    expect(card).to_contain_text('Ready at C4020')
    page.wait_for_timeout(900)
    scale = test('map').get_attribute('data-scale')
    assert scale
    assert exposed(), 'Place is clipped within the order panel'

    # C3922 contains 1 KRRC on the opposing side of the frontier.
    hit('C3922')
    expect(card).to_contain_text('outside the on-map truck allocation area')
    expect(commit).to_be_disabled()
    assert saved() == before
    capture('refused')
    hit('C4020')
    expect(card).to_contain_text('Ready at C4020')
    expect(commit).to_be_enabled()
    assert exposed() and saved() == before
    capture('ready')
    # Open water northeast of Sollum in this view has no land hit target.
    # A miss must disarm the prior preview before another order can be sent.
    canvas = page.locator('canvas.sf3-surface').bounding_box()
    x, y = canvas['x'] + canvas['width']*.79, canvas['y'] + canvas['height']*.36
    assert not page.evaluate("([x,y]) => document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y])
    page.mouse.click(x, y)
    expect(card).to_be_visible()
    expect(commit).to_be_disabled()
    expect(card).not_to_contain_text('Ready at C4020')
    assert saved() == before
    capture('miss')
    hit('C4020')
    expect(commit).to_be_enabled()
    assert exposed() and saved() == before
    commit.click()
    expect(card).to_be_hidden()
    expect(test('log-entries')).to_contain_text('Supply unit placed at C4020')
    after = saved()
    original, paid = json.loads(before), json.loads(after)
    assert paid['starting_pool_left'] == {'axis': {'2': 70}}
    assert original['motorisation'] == paid['motorisation']
    created = paid['pieces'].keys() - original['pieces'].keys()
    assert len(created) == 1
    unit_id, = created
    unit = paid['pieces'][unit_id]
    assert unit['kind'] == 'supply-unit' and unit['side'] == 'axis'
    assert unit['location'] == {'hex': 'C4020'} and unit['motorised'] == 30
    assert unit['load'] == {'ammo': 40, 'fuel': 60} and unit['cp_spent'] == 0

    # Neither input exceeds its individual maximum. Together the two
    # amounts would need 26 spare points, one more than this stack has.
    test('equip-unit').click()
    carrier = 'unit:it:i-libyan-mtr-bn'
    card.get_by_label('Unit to equip').select_option(carrier)
    expect(card).to_contain_text('25 spare points at C3617')
    ammo = card.get_by_label('Ammunition')
    ammo.fill('25')
    card.get_by_label('Fuel').fill('3')
    expect(card).to_contain_text('fit the spare points')
    expect(commit).to_be_disabled()
    assert saved() == after
    capture('over-capacity')
    ammo.fill('1')
    expect(card).to_contain_text('23 points remain at C3617')
    expect(commit).to_be_enabled()
    assert exposed() and saved() == after
    capture('load')
    commit.click()
    expect(card).to_be_hidden()
    expect(test('log-entries')).to_contain_text('I Libyan Mtr Bn takes 7 motorisation points')
    after = saved()
    loaded = json.loads(after)
    assert paid['motorisation']['axis']['C3617'] == 30
    assert loaded['motorisation']['axis']['C3617'] == 23
    assert loaded['pieces'][carrier]['motorised'] == 7
    assert loaded['pieces'][carrier]['cp_spent'] == 0
    assert loaded['starting_loads'][carrier] == {'ammo': 1, 'fuel': 3}

    page.reload()
    page.get_by_role('button', name=re.compile('Continue campaign', re.I)).click()
    test('form-supply').click()
    expect(card).to_contain_text('70 medium points')
    expect(card).to_contain_text('40 remain')
    card.get_by_role('button', name='Cancel').click()
    expect(card).to_be_hidden()
    assert saved() == after, 'Reload or cancelling a second preview changed the save'
    page.get_by_text('Auto-deploy remaining forces').click()
    expect(test('clock')).to_contain_text('initiative', timeout=60000)
    deployed = json.loads(saved())
    assert deployed['starting_loads'][carrier] == {'ammo': 1, 'fuel': 3}
    assert deployed['pieces'][unit_id] == unit
    assert deployed['starting_pool_left'] == paid['starting_pool_left']
    assert not errors, errors
    print(f'{width}x{height} rejected C3922, placed {unit_id} at C4020, preserved through deployment')
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    exercise(browser, 1440, 900)
    exercise(browser, 1280, 720)
    browser.close()
