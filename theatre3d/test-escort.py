"""Run after building Sandfront-3D.html. Optional first argument saves desktop renders."""
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
# Replay the recorded orders up to IX Libyan detailing three guards.
# No edited save or new fixture is needed.
REPLAY = """
import {readFileSync} from 'node:fs'
import {Game} from './land-runtime.mjs'
const input=JSON.parse(readFileSync('land/fixtures/graziani-victory.json','utf8'))
const game=Game.newGame(input.scenario,BigInt(input.seed))
try{
 for(const {player,order} of input.orders.slice(0,79)){
   const result=JSON.parse(game.apply(player,JSON.stringify(order)))
   if(!result.ok)throw Error(JSON.stringify(result.illegal))
 }
 process.stdout.write(game.save())
}finally{game.free()}
"""


def inspect(browser, snapshot, width, height):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    page.set_default_timeout(30000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.goto((ROOT / 'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    page.locator('input[aria-label="Load a save"]').set_input_files(
        dict(name='escort.json', mimeType='application/json', buffer=snapshot))
    expect(test('sf3-answer')).to_contain_text('prisoner', timeout=60000)
    goto = page.get_by_label('Go to hex')
    goto.fill('C4021')
    goto.press('Enter')
    test('sf3-answer').click()
    expect(test('march-panel')).to_be_focused()
    saved = page.evaluate("localStorage.getItem('cna:autosave')")
    assert saved
    count = page.get_by_label('Points to march from C4021')
    arm = test('march-arm')
    expect(test('escort-march')).to_have_text('12 marching · 3 guards')
    expect(test('escort-camp')).to_have_text('0 remaining · 0 guards')
    for value in ['0', '2.5', '13']:
        count.fill(value)
        expect(arm).to_be_disabled()
        expect(test('escort-plan')).to_have_count(0)
    count.fill('11')
    expect(test('escort-march')).to_have_text('11 marching · 3 guards')
    expect(test('escort-camp')).to_have_text('1 remaining · 0 guards')
    expect(test('escort-plan')).to_contain_text('1 left unguarded at C4021')
    expect(test('escort-plan')).to_contain_text('at most 10')
    if OUT:
        OUT.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=OUT / f'escort-split-{width}.png')
    count.fill('10')
    expect(test('escort-march')).to_have_text('10 marching · 2 guards')
    expect(test('escort-camp')).to_have_text('2 remaining · 1 guard')
    expect(test('escort-plan')).to_contain_text('2 stay under guard')
    arm.click()
    expect(test('escort-camp')).to_have_text('2 remaining · 1 guard')
    expect(test('march-send')).to_be_disabled()
    test('march-panel').get_by_role('button', name='Cancel', exact=True).click()
    count.fill('12')

    controls = test('guard-controls')
    unit = controls.get_by_label('Unit for guards')
    amount = controls.get_by_label('Guard points')
    detail = controls.get_by_role('button', name='Detail guards')
    release = controls.get_by_role('button', name='Release guards')
    unit.select_option('unit:it:ix-libyan-bn')
    amount.fill('3')
    expect(test('guard-release-risk')).to_contain_text('12 prisoner points uncovered')
    expect(release).to_be_enabled()
    expect(detail).to_be_disabled()
    assert page.evaluate("localStorage.getItem('cna:autosave')") == saved
    controls.scroll_into_view_if_needed()
    for target in [count, arm, unit, amount, detail, release]:
        box = target.bounding_box()
        assert box and min(box['width'], box['height']) >= 44, box
    left, right = detail.bounding_box(), release.bounding_box()
    assert left['x'] + left['width'] + 7 <= right['x'], (left, right)
    if OUT:
        page.screenshot(path=OUT / f'escort-controls-{width}.png')

    release.click()
    expect(test('escort-plan')).to_contain_text('Only 0 here')
    expect(arm).to_be_disabled()
    expect(test('guard-release-risk')).to_have_count(0)
    unit.select_option('unit:it:ix-libyan-bn')
    amount.fill('3')
    expect(detail).to_be_enabled()
    detail.click()
    expect(test('escort-march')).to_have_text('12 marching · 3 guards')
    expect(arm).to_be_enabled()
    assert not errors, errors[:3]
    page.close()


if __name__ == '__main__':
    save = subprocess.check_output(['node', '--input-type=module', '-e', REPLAY], cwd=ROOT)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True,
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for viewport in [(1280, 720), (1440, 900)]:
            inspect(browser, save, *viewport)
        browser.close()
    print('PASS prisoner split previews, cancellation, guard release and reassignment')
