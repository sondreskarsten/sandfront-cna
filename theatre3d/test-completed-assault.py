"""Verify staff and manual endings against the same native assault position."""
from pathlib import Path
import json
import subprocess
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAVES = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = ROOT / 'Sandfront-3D.html'
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
ENDING = """
import { Game } from './land-runtime.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const g=Game.load(readFileSync(process.argv[2],'utf8'))
const before=JSON.parse(g.view())
const res=JSON.parse(g.apply(before.to_act,JSON.stringify('pass')))
assert.equal(res.ok.length,1)
assert.equal(res.ok[0]['phase-started'].clock.segment,'reserve-release')
assert.equal(JSON.parse(g.view()).to_act,before.to_act)
process.stdout.write(g.save())
g.free()
"""


def trial(browser, name):
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=900))
    page.set_default_timeout(45000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    test = page.get_by_test_id
    save = lambda: page.evaluate("localStorage.getItem('cna:autosave')")
    file = SAVES / (name + '.json')
    before = file.read_text(encoding='utf8')
    side = 'cw' if name.startswith('cw-') else 'axis'
    auto = name.startswith(('cw-', 'axis-'))
    try:
        page.goto(BUILD.as_uri())
        page.get_by_label('Load a save').set_input_files(file)
        expect(page.locator('.sf3-perspective')).to_be_visible()
        if auto:
            expected = subprocess.check_output(['node', '--input-type=module', '-', str(file)],
                input=ENDING.encode(), cwd=ROOT).decode()
        test('commanders').click()
        test('seat-' + ('cw' if side == 'axis' else 'axis')).select_option('bot')
        expect(test('finish-assaults')).to_have_count(0)
        test('staff-' + side).check()
        expect(test('finish-assaults')).not_to_be_checked()
        test('run').click()
        expect(test('pause-auto')).to_have_count(0)
        assert save() == before
        test('commanders').click()
        test('finish-assaults').check()
        if name == 'axis-172':
            test('pace').select_option('1000')
            # Pause as soon as automatic play starts, before the first order.
            page.evaluate("""() => {
                const observer = new MutationObserver(() => {
                    const b=document.querySelector('[data-testid=pause-auto]')
                    if (b && b.textContent.trim()==='Pause') {
                        observer.disconnect()
                        b.click()
                    }
                })
                observer.observe(document.body,{childList:true,subtree:true})
            }""")
        test('run').click()
        if name == 'axis-172':
            expect(test('pause-auto')).to_have_text('Resume')
            expect(test('step-auto')).to_have_count(0)
            page.wait_for_function("() => JSON.parse(localStorage.getItem('cna:local-command'))?.paused")
            assert save() == before
            page.reload()
            test('continue').click()
            expect(test('pause-auto')).to_have_text('Resume')
            expect(test('step-auto')).to_have_count(0)
            assert save() == before
            test('pause-auto').click()
        if auto:
            expect(test('log-entries')).to_contain_text('staff closed completed assaults')
            for order, label in [('end-segment','Move again'), ('pass','Finish movement and combat')]:
                choice = test('phase-controls').locator('[data-order="' + order + '"]')
                expect(choice).to_be_enabled()
                expect(choice).to_have_text(label)
                expect(choice).to_be_in_viewport(ratio=1)
            expect(test('phase-controls').locator('[data-order="release-reserve"]')).to_have_count(0)
            expect(test('lane-strip')).to_be_hidden()
            assert save() == expected
        else:
            expect(test('assault-panel' if name == 'targets' else 'assault-placement')).to_be_visible()
            assert save() == before
        expect(test('pause-auto')).to_have_count(0)
        assert not errors, errors
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / ('finish-' + name + '.png'))
        print('PASS', name, 'native reserve handover' if auto else 'choice retained')
    except Exception:
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / ('finish-error-' + name + '.png'))
        print(name, errors, page.locator('.sf-guide').inner_text(timeout=3000)[:300])
        raise
    finally:
        page.close()



def reserve_decision(browser, finish):
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=900))
    page.set_default_timeout(50000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    test = page.get_by_test_id
    file = SAVES / 'real-reserve38.json'
    unit = 'unit:cw:1-krrc'
    path = [{'release-reserve': {'pieces': [unit]}}, finish]
    expected = subprocess.check_output(['node', '--input-type=module', '-', str(file), json.dumps(path)],
        cwd=ROOT, input=b"""
import {Game} from './land-runtime.mjs'
import {readFileSync} from 'node:fs'
const g = Game.load(readFileSync(process.argv[2],'utf8'))
const saves=[g.save()]
for (const order of JSON.parse(process.argv[3])){
  const result=JSON.parse(g.apply('cw', JSON.stringify(order)))
  if(!result.ok) throw Error(JSON.stringify(result))
  saves.push(g.save())
}
process.stdout.write(JSON.stringify(saves))
g.free()
""")
    before, released, after = json.loads(expected)
    try:
        page.goto(BUILD.as_uri())
        page.get_by_label('Load a save').set_input_files(file)
        release = page.locator('[data-order="release-reserve"]')
        find = test('find-reserve')
        expect(find).to_contain_text('1 KRRC')
        expect(find).to_contain_text('C3922')
        expect(release).to_have_count(0)
        find.click()
        expect(find).to_have_attribute('aria-pressed','true')
        expect(release).to_have_text('Release 1 KRRC')
        assert page.evaluate("localStorage.getItem('cna:autosave')") == before
        if OUT and finish == 'end-segment':
            OUT.mkdir(exist_ok=True, parents=True)
            release.scroll_into_view_if_needed()
            page.screenshot(path=OUT/'release-krrc.png')
        release.click()
        expect(find).to_have_count(0)
        assert page.evaluate("localStorage.getItem('cna:autosave')") == released
        test('phase-controls').locator('[data-order="' + finish + '"]').click()
        page.wait_for_function("s=>localStorage.getItem('cna:autosave')===s", arg=after)
        assert not errors, errors
        print('PASS', '1 KRRC', finish, 'native states matched')
    except Exception:
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT/'reserve-error.png')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=FLAGS)
        expect.set_options(timeout=25000)
        for position in ['axis-172', 'cw-296', 'targets', 'free-placement']:
            trial(browser, position)
        for finish in ['end-segment','pass']:
            reserve_decision(browser, finish)
        browser.close()
