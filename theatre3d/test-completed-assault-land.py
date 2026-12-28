"""Run after LAND_ASSAULT_SAVES=... node --test tests/completed-assault-land.mjs.

python theatre3d/test-completed-assault-land.py SAVES [SCREENSHOTS [BUILD]]
"""
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAVES = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / 'Sandfront-3D.html'
RUNTIME = BUILD.parent if (BUILD.parent / 'land-runtime.mjs').exists() else ROOT
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
RESERVE = 'unit:it:1-saharan-libyan-bn'


def manual(path, *orders):
    return subprocess.check_output(['node', '--input-type=module', '-', str(path), json.dumps(orders)],
        cwd=RUNTIME, input=b"""
import {readFileSync} from 'node:fs'
import {Game} from './land-runtime.mjs'
import {issue,view} from './tests/video-tools.mjs'
const g=Game.load(readFileSync(process.argv[2],'utf8')),side=view(g).to_act
try{
  for(const order of JSON.parse(process.argv[3]))issue(g,side,order)
  process.stdout.write(g.save())
}finally{g.free()}
""").decode()


def screenshot(page, name):
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
        page.screenshot(path=OUT / ('land-assault-' + name + '.png'))


def trial(page, case):
    ui = page.get_by_test_id
    save = lambda: page.evaluate("localStorage.getItem('cna:autosave')")
    page.goto(BUILD.as_uri())
    if case == 'solo':
        ui('seed').fill('53')
        ui('land-only').click()
        ui('play').click()
        expect(page.locator('.sf-guide-title small')).to_have_text('Axis · Human', timeout=120000)
        expect(ui('clock')).to_contain_text('initiative')
        ui('commanders').click()
        expect(ui('seat-cw')).to_have_value('bot')
        expect(ui('staff-axis')).to_have_count(0)
        expect(ui('finish-assaults')).to_be_checked()
        ui('finish-assaults').uncheck()
        ui('run').click()
        page.wait_for_function("() => JSON.parse(localStorage.getItem('cna:local-command'))?.finishAssaults === false")
        page.reload()
        ui('continue').click()
        ui('commanders').click()
        expect(ui('finish-assaults')).not_to_be_checked()
        return

    name = 'axis' if case == 'manual' else case
    path = SAVES / (name + '.json')
    before = path.read_text(encoding='utf8')
    human = 'cw' if name in ('cw', 'retreat') else 'axis'
    page.get_by_label('Load a save').set_input_files(path)
    expect(page.locator('.sf3-perspective')).to_be_visible()
    ui('commanders').click()
    expect(ui('finish-assaults')).to_have_count(0)
    ui('seat-' + ('cw' if human == 'axis' else 'axis')).select_option('bot')
    expect(ui('staff-' + human)).to_have_count(0)
    expect(ui('finish-assaults')).not_to_be_checked()
    if case != 'manual':
        ui('finish-assaults').check()
    assert save() == before
    ui('run').click()
    controls = ui('phase-controls')
    finish = controls.locator('[data-order="pass"]')
    if case == 'manual':
        expect(ui('pause-auto')).to_have_count(0)
        assert save() == before
        finish.click()

    if name in ('axis', 'cw', 'reserve'):
        expected = manual(path, 'pass')
        if case != 'manual':
            expect(ui('log-entries')).to_contain_text('staff closed completed assaults')
        expect(controls.locator('[data-order="end-segment"]')).to_have_text('Move again')
        expect(finish).to_have_text('Finish movement and combat')
        expect(finish).to_be_enabled()
        expect(ui('pause-auto')).to_have_count(0)
        assert save() == expected
        if name == 'reserve':
            find = ui('find-reserve')
            expect(find).to_have_attribute('data-unit', RESERVE)
            expect(find).to_contain_text('C0716')
            find.click()
            release = controls.locator('[data-order="release-reserve"]')
            expect(release).to_be_enabled()
            assert save() == expected
            release.scroll_into_view_if_needed()
            screenshot(page, case)
            release.click()
            expect(find).to_have_count(0)
            assert save() == manual(path, 'pass', {'release-reserve': {'pieces': [RESERVE]}})
        elif case == 'axis':
            screenshot(page, case)
        return

    # This state must survive even with the preference explicitly enabled.
    page.wait_for_function("() => JSON.parse(localStorage.getItem('cna:local-command'))?.finishAssaults === true")
    expect(ui('pause-auto')).to_have_count(0)
    if case == 'release':
        expect(ui('release-panel')).to_be_visible()
        button = page.locator('[data-order="release-anti-armour"]')
        expect(button).to_be_enabled()
        assert save() == before
        screenshot(page, case)
        button.click()
        expect(ui('assault-panel')).to_contain_text('C3721')
        assert save() == manual(path, {'release-anti-armour': {
            'piece': 'unit:it:1st-libyan-anti-tank-coy', 'target': 'C3721', 'points': 1}})
    elif case == 'retreat':
        expect(finish).to_be_enabled()
        assert save() == before
        finish.click()
        expect(ui('pending')).to_be_visible()
        assert save() == manual(path, 'pass')
        assert 'forced-retreat' in json.loads(save())['pending']
        screenshot(page, case)
    else:
        expect(ui('assault-placement' if case == 'placement' else 'assault-panel')).to_be_visible()
        assert save() == before


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=FLAGS)
        expect.set_options(timeout=30000)
        for name in ['solo', 'manual', 'axis', 'cw', 'reserve', 'targets', 'placement', 'release', 'retreat']:
            page = browser.new_page(offline=True, viewport=dict(width=1366, height=768))
            page.set_default_timeout(45000)
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            try:
                trial(page, name)
                assert not errors, errors
                print('PASS Land', name, flush=True)
            except Exception:
                screenshot(page, 'error-' + name)
                print(name, errors)
                raise
            finally:
                page.close()
        browser.close()
