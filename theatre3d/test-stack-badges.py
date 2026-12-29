"""Run python theatre3d/test-stack-badges.py [screenshots] [Sandfront-3D.html]."""
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

# A controlled first movement phase with Replay 88's two stack sizes and
# co-located ship. Move the Commonwealth defenders clear of the space
# between the two stacks as it is on the replay screen.
SETUP = """
import {Game,LandOrders} from './land-runtime.mjs'
import {issue,view} from './tests/video-tools.mjs'
const g=Game.combinedGame('grazianis-offensive',6n)
LandOrders.deploy(g)
for(let n=0;n<40;n++){
 const v=view(g)
 if(!v.support&&v.clock.segment==='movement') break
 issue(g,v.to_act,v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:'axis'}}:'pass')
}
const v=view(g),s=JSON.parse(g.save())
g.free()
if(v.to_act!=='axis'||v.pending||v.clock.segment!=='movement')throw Error('Unexpected movement opening')
for(const [id,p] of Object.entries(s.pieces)){
  if(p.location.hex==='C3922')p.location={hex:'C3724'}
  if(p.location.hex==='C4020' && ['combat','hq'].includes(p.kind))p.location={hex:'C4021'}
  if(p.location.hex==='C3920' && id!=='unit:it:ixl-tank-bn')p.location={hex:'C3923'}
}
s.pieces['ship:cw:valiant'].location={hex:'C3923'}
const test=Game.load(JSON.stringify(s)),position=view(test)
if(position.to_act!=='axis'||position.pending)throw Error('Unexpected test position')
process.stdout.write(test.save())
test.free()
"""

# Read actual text paint, independent of the code responsible for picking.
# Canvas coordinates are backing pixels, Playwright works in CSS pixels.
READ_PAINT = """canvas => {
  const c=canvas.getContext('2d'), clear=c.clearRect, text=c.fillText
  c.clearRect=function(...args){window.counts=[];return clear.apply(this,args)}
  c.fillText=function(name,x,y,...args){
    if(window.counts && /^×[0-9]+$/.test(name)){
      const p=this.getTransform().transformPoint({x,y}), r=canvas.getBoundingClientRect()
      window.counts.push({name,x:r.left+p.x*r.width/canvas.width,y:r.top+p.y*r.height/canvas.height})
    }
    return text.call(this,name,x,y,...args)
  }
}"""


def exercise(page, saved):
    test = page.get_by_test_id
    stack = test('stack-panel')
    ticks = stack.locator('input.tick:checked')

    def settle():
        page.evaluate("""async () => {
            await document.fonts.ready
            for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)
        }""")

    def capture(name):
        if OUT:
            page.screenshot(path=OUT / (name + '.png'))

    def unchanged():
        assert page.evaluate("localStorage.getItem('cna:autosave')") == saved

    def ground(h):
        box = page.locator(f'.base .hex[data-hex="{h}"]').bounding_box()
        page.mouse.click(box['x'] + box['width']/2, box['y'] + box['height']/2)
        expect(stack.locator('.hex').first).to_have_text(h)
        settle()

    def count(n):
        # Find the printed number nearest to its known owner. Require a
        # different underlying SVG hit, or the original bug would also pass.
        return page.evaluate("""n => {
            const g=document.querySelector('.base .hex[data-hex="C3923"]').getBoundingClientRect()
            const d=p=>Math.hypot(p.x-g.x-g.width/2,p.y-g.y-g.height/2)
            const p=window.counts.filter(p=>p.name==='×'+n).sort((a,b)=>d(a)-d(b))[0]
            if(!p||d(p)>2.5*g.width)return null
            for(const dx of [0,4,-4,7,-7]){
              const x=p.x+dx,y=p.y
              const under=document.elementFromPoint(x,y)?.closest('svg.map [data-hex]')?.dataset.hex
              if(under&&under!=='C3923')return {x,y,under}
            }
        }""", n)

    tags = page.locator('canvas.sf3-tags')
    tags.evaluate(READ_PAINT)
    for mode in ('overhead', 'perspective'):
        test('sf3-camera').click()
        expect(test('sf3-camera')).to_have_attribute('aria-pressed', str(mode == 'perspective').lower())
        page.locator('form.controls [title="Return to the opening front"]').click()
        settle()
        ground('C4021')
        expect(ticks).to_have_count(11)
        expect(page.locator('.stack[data-stack="C3923"]')).to_have_attribute('data-count', '10')
        expect(page.locator('.ship[data-ship="ship:cw:valiant"]')).to_have_attribute('data-hex', 'C3923')
        point = count(10)
        if not point:
            capture(mode + '-front')
            print('Front labels', page.evaluate('window.counts'))
            page.get_by_role('button', name='Zoom out', exact=True).click()
            settle()
            point = count(10)
        if not point:
            capture(mode + '-wide')
            page.locator('form.controls [title="Return to the opening front"]').click()
            page.locator('form.controls [aria-label="Zoom in"]').click()
            settle()
            point = count(10)
        assert point, page.evaluate('window.counts')
        x, y = point['x'], point['y']
        page.mouse.move(x, y)
        expect(page.locator('.locator strong')).to_have_text('C3923')
        expect(page.locator('.base [data-stack-hover]')).to_have_attribute('data-hex', 'C3923')
        capture(mode + '-over-count')
        # Panning from the count must not change the selected stack.
        original = test('map').get_attribute('viewBox')
        page.mouse.down()
        page.mouse.move(x+32, y-16, steps=2)
        page.mouse.up()
        settle()
        assert test('map').get_attribute('viewBox') != original
        expect(stack.locator('.hex').first).to_have_text('C4021')
        unchanged()
        # Pan back to the same view by reversing the gesture.
        page.mouse.down()
        page.mouse.move(x, y, steps=2)
        page.mouse.up()
        settle()
        point = count(10)
        assert point, page.evaluate('window.counts')
        page.mouse.click(point['x'], point['y'])
        expect(stack.locator('.hex').first).to_have_text('C3923')
        expect(ticks).to_have_count(10)
        settle()
        unchanged()
        capture(mode + '-selected')
        print('PASS', mode, '×10 over', point, 'selected ten at C3923 without an order')

    # Counter and flat modes must drop the previous frame's banner pick.
    test('sf3-figures').click()
    expect(test('sf3-figures')).to_have_text('Counters')
    ground('C4021')
    expect(ticks).to_have_count(11)
    test('terrain-3d').click()
    expect(tags).to_be_hidden()
    ground('C3923')
    expect(ticks).to_have_count(10)
    unchanged()


if OUT:
    OUT.mkdir(parents=True, exist_ok=True)
position = subprocess.check_output(['node', '--input-type=module', '-'], cwd=ROOT, input=SETUP.encode())
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=FLAGS)
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    page.set_default_timeout(60000)
    expect.set_options(timeout=15000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    try:
        page.goto(BUILD.as_uri())
        page.get_by_label('Load a save').set_input_files(dict(name='stacks.json', mimeType='application/json', buffer=position))
        expect(page.locator('.sf3-perspective .sf3-tags')).to_be_visible(timeout=90000)
        saved = page.evaluate("localStorage.getItem('cna:autosave')")
        assert saved
        exercise(page, saved)
        assert not errors, errors
    except Exception:
        if OUT:
            page.screenshot(path=OUT / 'badge-error.png')
        print(errors, page.evaluate('window.counts'))
        raise
    finally:
        browser.close()
