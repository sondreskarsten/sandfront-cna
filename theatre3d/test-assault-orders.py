"""Run after tests/assault-order-handover.mjs with ASSAULT_SAVES set.
Usage: python theatre3d/test-assault-orders.py <saves> [screenshots] [offline HTML]
"""
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
TRACE = """
import {Game} from './land-runtime.mjs'
import {readFileSync} from 'node:fs'
const game = Game.load(readFileSync(process.argv[2], 'utf8'))
const saves = [game.save()]
for (const order of JSON.parse(process.argv[3])) {
  const side = JSON.parse(game.view()).to_act
  const result = JSON.parse(game.apply(side, JSON.stringify(order)))
  if (!result.ok) throw Error(JSON.stringify(result.illegal))
  saves.push(game.save())
}
game.free()
process.stdout.write(JSON.stringify(saves))
"""


def attack(target):
    return {'assault': {'target': target}}


def release(points):
    return {'release-anti-armour': {'piece': 'unit:it:iim-tank-bn', 'target': 'C3320', 'points': points}}


CASES = {
    'axis-multiple': [attack('C3020'), attack('C3320')],
    'cw-single-3': [attack('C3821')],
    'release-with-target': [release(1), release(1)],
    'release-without-target': [release(2)],
    'axis-finish': ['pass'],
}


def native_trace(name):
    result = subprocess.check_output(
        ['node', '--input-type=module', '-', str(FIX / (name + '.json')), json.dumps(CASES[name])],
        cwd=ROOT, input=TRACE.encode())
    return json.loads(result)


def trial(browser, name):
    expected = native_trace(name)
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=900))
    page.set_default_timeout(45000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    test = page.get_by_test_id
    targets = test('assault-panel').locator('[data-order="assault"]')
    finish = test('phase-controls').locator('[data-order="pass"]')
    end = test('phase-controls').locator('[data-order="end-segment"]')
    offer = test('release-anti-armour').locator('[data-order="release-anti-armour"]')
    points = test('release-points')

    def unchanged(step):
        assert page.evaluate("localStorage.getItem('cna:autosave')") == expected[step], (name, step)

    def issue(button, step):
        unchanged(step - 1)
        button.click()
        page.wait_for_function("s => localStorage.getItem('cna:autosave') === s", arg=expected[step])
        unchanged(step)

    def resolved_only_by(*hexes):
        expect(targets).to_have_text(['Resolve ' + h for h in hexes])
        expect(finish).to_have_count(0)
        expect(end).to_have_count(0)

    def can_finish():
        expect(test('assault-panel')).to_have_count(0)
        expect(end).to_have_count(0)
        expect(finish).to_have_text('Finish assaults')
        expect(finish).to_be_enabled()

    def inspect(control, suffix=''):
        expect(control).to_be_visible()
        control.scroll_into_view_if_needed()
        assert control.evaluate('e => e.scrollWidth <= e.clientWidth + 1'), name
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / ('assault-' + name + suffix + '.png'))

    try:
        page.goto(BUILD.as_uri())
        page.get_by_label('Load a save').set_input_files(FIX / (name + '.json'))
        expect(page.locator('.sf3-perspective')).to_be_visible()
        if name == 'axis-multiple':
            resolved_only_by('C3020', 'C3320', 'C3922')
            expect(test('sf3-answer')).to_have_text('Review targets →')
            expect(test('assault-transit').locator('summary')).to_be_visible()
            expect(test('off-map')).to_be_hidden()
            inspect(test('assault-panel'))
            test('sf3-answer').click()
            expect(test('assault-panel')).to_be_focused()
            unchanged(0)
            issue(targets.first, 1)
            resolved_only_by('C3320', 'C3922')
            issue(targets.first, 2)
            # The next orders belong to the Commonwealth's forced retreat.
            expect(test('assault-panel')).to_have_count(0)
            expect(test('phase-controls')).to_have_count(0)
        elif name == 'cw-single-3':
            resolved_only_by('C3821')
            inspect(test('assault-panel'))
            issue(targets, 1)
            can_finish()
        elif name.startswith('release-'):
            expect(points.locator('option')).to_have_text(['1', '2'])
            expect(points).to_have_value('2')
            expect(offer).to_have_text('Release 2 to assault')
            if name == 'release-with-target':
                resolved_only_by('C3320')
                points.select_option('1')
                expect(offer).to_have_text('Release 1 to assault')
                inspect(test('release-panel'))
                issue(offer, 1)
                resolved_only_by('C3320')
                expect(points).to_have_count(0)
                expect(offer).to_have_text('Release 1 to assault')
                issue(offer, 2)
            else:
                can_finish()
                inspect(test('release-panel'))
                issue(offer, 1)
            expect(test('release-panel')).to_have_count(0)
            resolved_only_by('C3320')
        else:
            can_finish()
            expect(test('release-panel')).to_have_count(0)
            inspect(test('assault-placement'))
            issue(finish, 1)
            expect(test('assault-placement')).to_have_count(0)
            expect(finish).to_have_text('Finish movement and combat')
            expect(end).to_have_text('Move again')
        unchanged(len(expected) - 1)
        assert not errors, errors
        print('PASS', name, len(expected) - 1, 'individual orders matched native saves')
    except Exception:
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / ('assault-' + name + '-error.png'))
        print(name, errors)
        raise
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
        expect.set_options(timeout=20000)
        for case in CASES:
            trial(browser, case)
        browser.close()
