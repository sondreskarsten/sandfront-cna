"""Inspect a single active 42 RTR after a legal move in the offline 3D client."""
from pathlib import Path
import json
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
  const own=game.save()
  play('end-segment')
  if(read().to_act==='cw')play({'gun-positions':{forward:[]}})
  assert.equal(read().to_act,'axis')
  assert.equal(read().pieces[id].location.hex,'E2803')
  process.stdout.write(JSON.stringify([own,game.save()]))
}finally{game.free()}
"""


def inspect(browser, state, width, own=True):
    mobile = width < 800
    label = f'scorpion-{width}' if own else f'scorpion-opponent-{width}'
    page = browser.new_page(viewport={'width':width,'height':844 if mobile else 900}, has_touch=mobile)
    page.set_default_timeout(90000)
    page.context.set_offline(True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto((ROOT / 'Sandfront-3D.html').as_uri())
        page.get_by_label('Load a save').set_input_files({
            'name':'flails.json', 'mimeType':'application/json', 'buffer':state
        })
        page.get_by_test_id('terrain-3d').wait_for()
        search = page.locator('form.controls input')
        search.fill('E2803')
        search.press('Enter')
        if mobile:
            # A phone can start on the regional map, where the game
            # deliberately hides miniatures. Return to terrain view.
            for _ in range(6):
                scale = float(page.locator('svg[data-scale]').get_attribute('data-scale'))
                if scale >= 2:
                    break
                page.get_by_role('button',name='Zoom in').tap()
                page.wait_for_function("old=>+document.querySelector('svg[data-scale]').dataset.scale>old",arg=scale)
            page.locator('.sf3-perspective').wait_for()
        trigger = page.get_by_test_id('sf3-inspect')
        expect(trigger).to_be_visible(timeout=90000)
        expect(trigger).to_be_enabled(timeout=90000)
        trigger.scroll_into_view_if_needed()
        print('Inspect',label,page.locator('svg[data-scale]').get_attribute('data-scale'),trigger.bounding_box())
        if mobile:
            trigger.tap()
        else:
            trigger.press('Enter')
        panel = page.locator('#sf3-dossier')
        canvas = page.get_by_test_id('model-canvas')
        expect(canvas).to_be_visible(timeout=90000)
        if own:
            expect(panel.locator('.d-intro h3')).to_have_text('Scorpion flail tank')
            expect(panel.locator('#sf3-intro')).to_contain_text('escort')
        else:
            assert canvas.get_attribute('aria-label').startswith('Tank miniature')
            assert 'Scorpion' not in panel.inner_text()
        if OUTPUT:
            page.wait_for_timeout(650)
            page.screenshot(path=str(OUTPUT / (label+'.png')))
        print(label,panel.locator('.d-intro').inner_text())
        page.keyboard.press('Escape')
        assert page.evaluate("localStorage.getItem('cna:autosave')")==state.decode()
        assert not errors,errors
    except Exception:
        if OUTPUT:
            page.screenshot(path=str(OUTPUT / ('failed-'+label+'.png')))
        raise
    finally:
        page.close()


if OUTPUT:
    OUTPUT.mkdir(parents=True, exist_ok=True)
snapshot, opponent = json.loads(subprocess.check_output(['node','--input-type=module','-e',PREPARE],cwd=ROOT))
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=[
        '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'
    ])
    for width in [1440,390]:
        inspect(browser,snapshot.encode(),width)
    inspect(browser,opponent.encode(),1440,own=False)
    browser.close()
