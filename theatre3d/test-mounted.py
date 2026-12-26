"""Play real mounted orders in the rebuilt offline client. Supply a capture directory for screenshots."""
import json
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
PREPARE = """
import {Game,LandOrders} from './land-runtime.mjs'
const [scenario,piece]=process.argv.slice(1)
const game=Game.newGame(scenario,7n)
const read=()=>JSON.parse(game.view())
const play=order=>{
  const result=JSON.parse(game.apply(read().to_act,JSON.stringify(order)))
  if(!result.ok)throw Error(JSON.stringify(result.illegal))
}
LandOrders.deploy(game)
play({'declare-initiative':{player_a:'axis'}})
for(let i=0;i<4;i++)play('pass')
if(read().pieces[piece].attached_to)play({detach:{piece}})
const view=read(), before=game.save()
const occupied=new Set(Object.values(view.pieces).map(p=>p.location?.hex))
const paths=JSON.parse(game.reachable('axis',JSON.stringify([piece]),'move')).ok
const step=paths.find(r=>r.path.length===1&&!r.fuel&&!r.dp&&!occupied.has(r.hex))
if(!step)throw Error('No empty adjacent destination')
play({move:{pieces:[piece],path:step.path,assault:false}})
console.log(JSON.stringify({before,after:game.save(),from:view.pieces[piece].location.hex,to:step.hex}))
game.free()
"""

def check(page, scenario, piece, label, width):
    sample = json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', PREPARE, scenario, piece], cwd=ROOT
    ))
    # Each independent position has its own autosave.
    page.get_by_label('Load a save').set_input_files({
        'name': 'movement.json', 'mimeType': 'application/json', 'buffer': sample['before'].encode()
    })
    page.locator('.sf3-perspective').wait_for()
    page.set_viewport_size({'width': width, 'height': 900 if width > 800 else 844})
    search = page.locator('form.controls input')
    search.fill(sample['from'])
    search.press('Enter')
    own = page.locator(f'li[data-unit="{piece}"] input.tick')
    own.check()
    for checkbox in page.locator(f'li.piece:not([data-unit="{piece}"]) input.tick').all():
        if checkbox.is_checked():
            checkbox.uncheck()
    moves = page.get_by_test_id('mounted-moves')
    expect(moves).to_contain_text(label)
    moves.locator('summary').click()
    expect(moves.locator('button').first).to_be_visible()
    assert page.evaluate("localStorage.getItem('cna:autosave')") == sample['before']
    page.get_by_test_id('assault').check()
    expect(moves).to_have_count(0)
    page.get_by_test_id('assault').uncheck()
    moves.locator('summary').click()
    if OUTPUT:
        moves.screenshot(path=str(OUTPUT / (label + '-orders.png')))
    expect(moves.locator('summary')).to_contain_text('adjacent')
    step = moves.locator(f'button[data-step="{sample["to"]}"]')
    expect(step).to_contain_text('CP')
    if width < 800:
        assert step.bounding_box()['height'] >= 44
        step.tap()
    else:
        step.focus()
        page.keyboard.press('Enter')
    page.wait_for_function("state => localStorage.getItem('cna:autosave') === state", arg=sample['after'])
    search.fill(sample['to'])
    search.press('Enter')
    page.get_by_test_id('sf3-inspect').click()
    canvas = page.get_by_test_id('model-canvas')
    expect(canvas).to_be_visible()
    assert label.lower() in canvas.get_attribute('aria-label').lower()
    expect(page.locator('#sf3-dossier .d-intro h3')).to_have_text(label)
    expect(page.locator('#sf3-intro')).to_contain_text('without fuel')
    if OUTPUT:
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUTPUT / (label + '.png')))
    page.keyboard.press('Escape')
    assert page.evaluate("localStorage.getItem('cna:autosave')") == sample['after']
    print(label, sample['from'], sample['to'], 'matches native save at', width)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=[
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'
    ])
    errors = []
    for position in [
        ('grazianis-offensive', 'unit:it:201st-bersaglieri-mitrg-coy', 'Motorcycle reconnaissance', 390),
        ('rommels-arrival', 'unit:it:3rd-bersaglieri-mitrg-bn', 'Motorcycle infantry', 1440),
        ('grazianis-offensive', 'unit:it:1-sahariano-camel-bn', 'Camel reconnaissance', 1440),
    ]:
        page = browser.new_page(viewport={'width':1440,'height':900}, has_touch=position[-1] < 800)
        page.set_default_timeout(90000)
        page.context.set_offline(True)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto((ROOT / 'Sandfront-3D.html').as_uri())
        try:
            check(page, *position)
        except Exception:
            if OUTPUT:
                page.screenshot(path=str(OUTPUT / 'failed.png'))
            raise
        finally:
            page.close()
    assert not errors, errors
    browser.close()
