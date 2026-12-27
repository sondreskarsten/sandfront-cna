"""Inspect a single active 42 RTR after a legal move in the offline 3D client."""
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
PREPARE = """
import {Game,LandOrders} from './land-runtime.mjs'
import assert from 'node:assert/strict'
const game=Game.newGame('the-last-chance',7n)
const id='unit:cw:42-rtr'
const read=()=>JSON.parse(game.view())
const play=order=>{
  const r=JSON.parse(game.apply(read().to_act,JSON.stringify(order)))
  assert.ok(r.ok,JSON.stringify(r.illegal))
}
try{
  LandOrders.deploy(game)
  for(let n=0;n<50;n++){
    const v=read()
    if(v.to_act==='cw'&&!v.pending&&v.clock.segment==='movement')break
    const choices=LandOrders.candidates(game,v)
    const option=choices.find(x=>x.order?.['declare-initiative']?.player_a==='cw'||x.order==='pass')||choices[0]
    play(option.order)
  }
  play({detach:{piece:id}})
  play({move:{pieces:[id],path:['E2803'],assault:false}})
  const v=read()
  assert.equal(v.to_act,'cw')
  assert.equal(v.pieces[id].location.hex,'E2803')
  assert.equal(Object.values(v.pieces).filter(p=>p.location?.hex==='E2803').length,1)
  process.stdout.write(game.save())
}finally{game.free()}
"""


def inspect(browser, state, width):
    mobile = width < 800
    page = browser.new_page(viewport={'width':1440,'height':900}, has_touch=mobile)
    page.set_default_timeout(90000)
    page.context.set_offline(True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto((ROOT / 'Sandfront-3D.html').as_uri())
        page.get_by_label('Load a save').set_input_files({
            'name':'flails.json', 'mimeType':'application/json', 'buffer':state
        })
        page.locator('.sf3-perspective').wait_for()
        page.set_viewport_size({'width':width,'height':844 if mobile else 900})
        search = page.locator('form.controls input')
        search.fill('E2803')
        search.press('Enter')
        trigger = page.get_by_test_id('sf3-inspect')
        if mobile:
            trigger.tap()
        else:
            trigger.focus()
            page.keyboard.press('Enter')
        panel = page.locator('#sf3-dossier')
        expect(page.get_by_test_id('model-canvas')).to_be_visible()
        expect(panel.locator('.d-intro h3')).to_have_text('Scorpion flail tank')
        expect(panel.locator('#sf3-intro')).to_contain_text('escort')
        if OUTPUT:
            page.wait_for_timeout(650)
            page.screenshot(path=str(OUTPUT / f'scorpion-{width}.png'))
        print(width,panel.locator('.d-intro').inner_text())
        page.keyboard.press('Escape')
        assert page.evaluate("localStorage.getItem('cna:autosave')")==state.decode()
        assert not errors,errors
    except Exception:
        if OUTPUT:
            page.screenshot(path=str(OUTPUT / f'failed-scorpion-{width}.png'))
        raise
    finally:
        page.close()


if OUTPUT:
    OUTPUT.mkdir(parents=True, exist_ok=True)
snapshot = subprocess.check_output(['node','--input-type=module','-e',PREPARE],cwd=ROOT)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=[
        '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'
    ])
    for width in [1440,390]:
        inspect(browser,snapshot,width)
    browser.close()
