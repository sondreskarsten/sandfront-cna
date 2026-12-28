"""Read the Land supply layer in a live, offline 3D client.

python theatre3d/test-transport-map.py [capture-directory] [Sandfront-3D.html]
Use the checkout containing the matching native bindings for the package.
"""
from pathlib import Path
from subprocess import run
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
# A legal move takes both units away from the only supply site in Benghazi.
# The empty and stocked convoy cases differ only in the initial medium load.
POSITION = """
import {Game,LandOrders} from './land-runtime.mjs'
import assert from 'node:assert/strict'
const variant=process.argv[2],medium=variant==='empty'?5:15
const game=Game.newGame('grazianis-offensive',53n),view=()=>JSON.parse(game.view())
function send(order){
  const result=JSON.parse(game.apply(view().to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify(result))
}
const piece='supply:axis:6'
send({'place-starting-trucks':{pool:2,hex:'A4827',trucks:{light:0,medium,heavy:25}}})
LandOrders.deploy(game)
send({'declare-initiative':{player_a:'axis'}})
send({'transfer-supply-transport':{piece,convoy:1,points:30}})
for(let i=0;i<6&&view().clock.segment!=='movement';i++)send('pass')
send({move:{pieces:[piece,'unit:it:xx-corps-artillery-regt'],path:['A4828'],assault:false}})
const v=view()
assert.equal(v.pieces[piece].location.hex,'A4828')
assert.equal(v.pieces[piece].motorised,30)
assert.equal(v.supply_convoys.axis[0].hex,'A4827')
assert.deepEqual(v.supply_convoys.axis[0].trucks,{light:0,medium:0,heavy:medium-5})
if(variant==='opponent'){
  send('end-segment')
  send({'gun-positions':{forward:[]}})
  assert.equal(view().to_act,'cw')
  assert.equal(view().supply_convoys,undefined)
}
process.stdout.write(game.save())
game.free()
"""

# Read the same foreground drawing that the player sees. No map DOM,
# order handler or game state is replaced.
OBSERVE = """(() => {
  const proto=CanvasRenderingContext2D.prototype, clear=proto.clearRect, fill=proto.fillText
  window.inks=[]
  proto.clearRect=function(...args){
    if(this.canvas.classList.contains('sf3-tags'))window.inks=[]
    return clear.apply(this,args)
  }
  proto.fillText=function(text){
    if(this.canvas.classList.contains('sf3-tags'))window.inks.push(text)
    return fill.apply(this,arguments)
  }
})()"""


def exercise(page, variant):
    ui = page.get_by_test_id
    page.add_init_script(OBSERVE)
    page.goto(BUILD.as_uri())
    private = variant in ('empty', 'idle')
    if variant == 'combined':
        ui('play').click()
        expect(page.locator('.sf-guide-title small')).to_have_text('Axis · Human', timeout=150000)
    else:
        save = run(['node', '--input-type=module', '-', variant], input=POSITION.encode(),
                   cwd=BUILD.parent, stdout=-1, check=True).stdout
        page.get_by_label('Load a save').set_input_files(dict(name='move.json', mimeType='application/json', buffer=save))
        expect(ui('clock')).to_contain_text('movement', timeout=90000)
    page.locator('.sf3-perspective').wait_for()
    facts = page.locator('.sf3-facts')
    before = page.evaluate("localStorage.getItem('cna:autosave')")

    def goto(site, suffix=''):
        box = page.get_by_placeholder('go to hex')
        box.fill(site)
        page.evaluate('window.inks=[]')
        box.press('Enter')
        expect(ui('stack-panel').locator('.hex')).to_have_text(site)
        expect(page.locator('canvas.sf3-surface')).to_be_visible()
        page.wait_for_function("() => window.inks.length > 0")
        # A visual frame draws first. The inspection card follows the
        # projected pointer and updates on the next animation frame.
        page.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))")
        labels = page.evaluate('window.inks')
        print(variant, site, 'labels', labels[:12], 'facts', facts.inner_text()[:130] if facts.is_visible() else '-')
        if OUT and (variant == 'idle' or site == 'A4827'):
            page.screenshot(path=OUT / f'map-{variant}-{site}{suffix}.png')
        return labels

    def centre(site):
        bounds = page.locator(f'.base .hexes [data-hex="{site}"]').bounding_box()
        x, y = bounds['x'] + bounds['width']/2, bounds['y'] + bounds['height']/2
        assert page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y]) == site
        return x, y

    for site in ('A4827', 'A4828'):
        labels = goto(site)
        x, y = centre(site)
        if private:
            expect(facts).to_be_visible()
            expect(facts).to_have_attribute('data-hex', site)
            page.mouse.move(x, y)
            expect(facts).to_have_attribute('data-hex', site)
            if site == 'A4827':
                empty = variant == 'empty'
                expect(facts).to_contain_text('Convoy 1')
                expect(facts).to_contain_text('Empty' if empty else '10 heavy parked')
                assert ('Empty' if empty else '10 free') in labels, labels
                assert 'Benghazi' in labels, labels
            else:
                expect(facts).to_contain_text('Supply 6 · 30/30 transport')
                assert any('1 supply' in text and '1 artillery' in text and 'infantry' not in text
                           for text in labels), labels
                assert '30/30' in labels, labels
        else:
            page.mouse.move(x, y)
            assert not {'10 free', 'Empty', '30/30'}.intersection(labels), labels
            expect(facts).not_to_contain_text('Convoy 1')
            expect(facts).not_to_contain_text('Supply 6')
        page.mouse.move(1120, 110)
    if variant == 'idle':
        # Hover a neighbour without switching the selection, then let
        # the pinned information for the moving unit return.
        page.mouse.move(*centre('A4827'))
        expect(facts).to_contain_text('10 heavy parked')
        page.mouse.move(1120, 110)
        expect(facts).to_contain_text('Supply 6 · 30/30 transport')
        page.get_by_label('Zoom in', exact=True).click()
        page.get_by_label('Zoom in', exact=True).click()
        labels = goto('A4827', '-detail')
        assert {'Benghazi', '10 free', '30/30'} <= set(labels), labels
        expect(facts).to_contain_text('10 heavy parked')
        for site in ('C4118', 'C4017'):
            labels = goto(site)
            assert 'Supply' in labels and not any('dummy' in text.lower() for text in labels), labels
    assert page.evaluate("localStorage.getItem('cna:autosave')") == before


with sync_playwright() as pw:
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    for variant in ('idle', 'empty', 'opponent', 'combined'):
        page = browser.new_page(offline=True, viewport=dict(width=1366, height=768))
        page.set_default_timeout(60000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        try:
            exercise(page, variant)
            assert not errors, errors
        except Exception:
            if OUT:
                page.screenshot(path=OUT / f'map-{variant}-failure.png')
            print(errors)
            raise
        finally:
            page.close()
    browser.close()
