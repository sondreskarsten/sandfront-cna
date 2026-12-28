"""Verify setting and clearing a single-weapon priority in the offline 3D game.

Generate ready.json with SANDFRONT_HANDOFF_SAVES and
node --test tests/interrupted-handoff.mjs. Pass its path, then optionally
the integrated HTML and a directory for the screenshot.
"""
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
READY = Path(sys.argv[1]).resolve()
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
OUT = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else None
TANK = 'unit:it:xxl-tank-bn'
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
         '--ignore-gpu-blocklist']

# The oracle runs the two native orders independently of the browser.
# Check the complete position after each one, including all stocks, dice
# streams, loss allocations and movement records, apart from the new log entry.
NATIVE = """
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game} from './land-runtime.mjs'

const [file,piece]=process.argv.slice(2)
const ready=readFileSync(file,'utf8')
const before=JSON.parse(ready)
const game=Game.load(ready)
try {
  const v=game.presentation()
  assert.equal(v.to_act,'axis')
  assert.equal(v.pending,null)
  assert.equal(v.paused,undefined)
  assert.equal(v.pieces[piece].location.hex,'C4321')
  assert.deepEqual(v.pieces[piece].weapons,[{weapon:'CV33',points:9}])
  assert.equal(v.pieces[piece].loss_order,undefined)
  for(const weapons of [['CV33'],[]]){
    const order={'set-loss-order':{piece,weapons}}
    const response=JSON.parse(game.apply('axis',JSON.stringify(order)))
    assert.deepEqual(response.ok,[{'loss-order-set':{piece,weapons}}])
    const save=game.save()
    const expected=structuredClone(before)
    if(weapons.length)expected.pieces[piece].loss_order=weapons
    expected.log.push({player:'axis',order})
    assert.deepEqual(JSON.parse(save),expected)
    before.log=expected.log
    console.log(JSON.stringify(save))
  }
} finally { game.free() }
"""


def play(page):
    runtime = BUILD.parent if (BUILD.parent / 'land-runtime.mjs').is_file() else ROOT
    raw = subprocess.check_output(
        ['node', '--input-type=module', '-', str(READY), TANK],
        cwd=runtime, input=NATIVE.encode('utf-8')
    ).decode('utf-8')
    selected, cleared = map(json.loads, raw.splitlines())
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(45000)

    def expect_save(expected):
        page.wait_for_function("s => localStorage.getItem('cna:autosave') === s", arg=expected)

    page.goto(BUILD.as_uri())
    page.get_by_label('Load a save').set_input_files(READY)
    expect(page.locator('.sf3-perspective canvas.sf3-surface')).to_be_visible(timeout=90000)
    initial = READY.read_text(encoding='utf-8')
    expect_save(initial)
    goto = page.get_by_placeholder('go to hex')
    goto.fill('C4321')
    goto.press('Enter')
    stack = page.get_by_test_id('stack-panel')
    expect(stack.locator('.hex').first).to_have_text('C4321')
    # Three CV33 battalions share this hex. Always address the XX(L) row.
    row = stack.locator(f'li[data-unit="{TANK}"]')
    button = row.get_by_test_id('loss-order').get_by_role('button')
    pressed = stack.get_by_test_id('loss-order').locator('button[aria-pressed="true"]')
    log = page.get_by_test_id('log-entries')
    expect(button).to_have_count(1)
    expect(button).to_contain_text('CV33')
    expect(button).to_have_attribute('aria-pressed', 'false')
    expect(button).to_have_attribute('data-order', 'set-loss-order')
    expect(pressed).to_have_count(0)
    expect_save(initial)

    button.click()
    expect(button).to_have_attribute('aria-pressed', 'true')
    expect(button).to_have_attribute('data-order', 'clear-loss-order')
    expect(pressed).to_have_count(1)
    expect(log).to_contain_text('XX(L) Tank Bn will lose CV33 first.')
    expect_save(selected)
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
        row.evaluate("e => e.scrollIntoView({block:'center', behavior:'instant'})")
        expect(button).to_be_in_viewport()
        page.screenshot(path=OUT / 'priority.png')

    button.click()
    expect(button).to_have_attribute('aria-pressed', 'false')
    expect(button).to_have_attribute('data-order', 'set-loss-order')
    expect(pressed).to_have_count(0)
    expect(log).to_contain_text('XX(L) Tank Bn leaves its losses to the engine.')
    expect_save(cleared)
    assert not errors, errors
    state = json.loads(cleared)
    print('PASS C4321 XX(L) CV33 set and cleared. Native saves match both orders.',
          'TOE', state['pieces'][TANK]['toe'], 'moved', len(state['moved']),
          'draws', state['rng']['draws'], 'campaign RNG', state['sandfront']['rng'])


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=FLAGS)
    page = browser.new_page(offline=True, viewport=dict(width=1600, height=1000))
    expect.set_options(timeout=30000)
    try:
        play(page)
    finally:
        page.close()
        browser.close()
