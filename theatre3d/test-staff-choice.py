"""Offline staff recommendations. Usage: python theatre3d/test-staff-choice.py [Sandfront-3D.html]"""
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUILD = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

# Use real orders up to the first Axis truck phase, never write or patch a fixture.
OPENING = """
import assert from 'node:assert/strict'
import {Game, LandOrders} from './land-runtime.mjs'
const game = Game.combinedGame('grazianis-offensive', 7n)
LandOrders.deploy(game)
const cases = []
for (let i = 0; i < 100; i++) {
  const v = JSON.parse(game.view())
  const {order} = LandOrders.candidates(game, v)[0]
  const phase = v.support?.phase
  const check = v.to_act === 'axis' && (phase === 'works' || phase === 'convoy')
  if (check) {
    const first = v.support.commands[0]
    if (phase === 'works') {
      assert.ok(first.priority <= 0)
      assert.equal(order.campaign, 'end')
    } else {
      assert.equal(first.id, 'auto-convoy')
      assert.equal(order.campaign, 'run-T30-C3419-stores')
    }
    const cmd = v.support.commands.find(c => c.id === order.campaign)
    cases.push({save: game.save(), phase, id: order.campaign,
      title: cmd?.title ?? 'End ' + v.support.title.toLowerCase()})
  }
  const result = JSON.parse(game.apply(v.to_act, JSON.stringify(order)))
  assert.ok(result.ok, JSON.stringify(result.illegal))
  if (check && phase === 'convoy') {
    const marker = JSON.parse(game.view()).field.markers.find(m => m.hex === 'C3419')
    assert.equal(marker.stores, 50)
    cases.at(-1).logistics = JSON.parse(game.save()).sandfront.logistics.axis
    break
  }
}
game.free()
assert.deepEqual(cases.map(c => c.phase), ['works', 'convoy'])
console.log(JSON.stringify(cases))
"""


def trial(browser, cases):
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(60000)
    page.goto(BUILD.as_uri())
    pick = page.get_by_test_id('staff-pick')
    for case in cases:
        page.get_by_label('Load a save').set_input_files(dict(
            name=case['phase'] + '.json', mimeType='application/json', buffer=case['save'].encode()))
        expect(pick).to_have_text(case['title'] + ' →', timeout=15000)
        n = len(json.loads(case['save'])['sandfront']['actions'])
        pick.click()
        page.wait_for_function("""n => {
            const s = JSON.parse(localStorage.getItem('cna:autosave'))
            return s?.sandfront.actions.length > n
        }""", arg=n)
        state = page.evaluate("JSON.parse(localStorage.getItem('cna:autosave')).sandfront")
        assert len(state['actions']) == n + 1
        assert state['actions'][-1][1:] == ['axis', case['phase'], case['id']], state['actions'][-1]
        if case['phase'] == 'convoy':
            assert state['logistics']['axis'] == case['logistics'], 'Axis balances differ from automatic play'
        print('PASS', case['phase'], case['id'])
    assert not errors, errors
    page.close()


fixtures = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', OPENING], cwd=ROOT))
with sync_playwright() as pw:
    chrome = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    trial(chrome, fixtures)
    chrome.close()
