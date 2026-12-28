"""Use STAFF_HANDOVER_SAVES from the first-turn test. Run on the actual offline desktop game."""
from pathlib import Path
import sys, subprocess
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
folder = Path(sys.argv[1]).resolve()
build = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else root/'Sandfront-3D.html'
out = Path(sys.argv[3]).resolve() if len(sys.argv)>3 else None
if out:
    out.mkdir(exist_ok=True, parents=True)
flags = ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
manual = """
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {Game} from './land-runtime.mjs'
const [source,who,n]=process.argv.slice(2)
const g=Game.load(readFileSync(source,'utf8'))
for(let i=0;i<Number(n);i++){
  const v=JSON.parse(g.view())
  assert.equal(v.pending.losses.ask.side,who)
  assert.ok(JSON.parse(g.apply(who,JSON.stringify('pass'))).ok)
}
if(Number(n)>0)assert.notEqual(JSON.parse(g.view()).to_act,who)
process.stdout.write(g.save())
g.free()
"""

def case(browser, fixture, side, count):
    data=folder/(fixture+'.json')
    target=subprocess.check_output(['node','--input-type=module','-',str(data),side,str(count)],
                                   cwd=root,input=manual.encode()).decode()
    page=browser.new_page(offline=True,viewport=dict(width=1440,height=900))
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_default_timeout(30000)
    test=page.get_by_test_id
    get=lambda:page.evaluate("localStorage.getItem('cna:autosave')")
    try:
        page.goto(build.as_uri())
        page.get_by_label('Load a save').set_input_files(data)
        expect(page.locator('.sf3-perspective')).to_be_visible()
        expect(test('pause-auto')).to_have_count(0)
        page.wait_for_function("!!localStorage.getItem('cna:autosave')")
        assert get()==data.read_text(encoding='utf8')
        test('commanders').click()
        for key in ('cw','axis'):
            expect(test('losses-'+key)).not_to_be_checked()
        test('losses-'+side).check()
        if out and fixture=='cw':
            page.screenshot(path=out/'staff-orders.png')
        test('run').click()
        if count:
            page.wait_for_function("save => localStorage.getItem('cna:autosave') === save",arg=target)
            expect(test('log-entries').locator('li.event',has_text='staff assigned combat losses.')).to_have_count(count)
        page.wait_for_timeout(850)
        expect(test('pause-auto')).to_have_count(0)
        expect(test('sf3-way')).to_be_hidden()
        expect(test('lane-strip')).to_be_hidden()
        if not count:
            expect(test('loss-placement')).to_be_visible()
        assert get()==target
        if out:
            page.screenshot(path=out/('losses-'+fixture+'.png'))
        # A reload keeps the preference, without extending it to the other player.
        page.wait_for_function("key => JSON.parse(localStorage.getItem('cna:local-command'))?.autoLoss?.[key]",arg=side)
        page.reload()
        test('continue').click()
        test('commanders').click()
        expect(test('losses-'+side)).to_be_checked()
        expect(test('losses-'+('axis' if side=='cw' else 'cw'))).not_to_be_checked()
        assert get()==target
        assert not errors,errors
        print('PASS',fixture,count,'native defaults, manual save identical, stopped on next decision')
    except Exception:
        print(errors,page.locator('body').inner_text()[:600],flush=True)
        if out:
            page.screenshot(path=out/'staff-error.png')
        raise
    finally:
        page.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True,args=flags)
    expect.set_options(timeout=20000)
    case(browser,'cw','cw',1)
    case(browser,'axis','axis',2)
    case(browser,'cw-held','cw',0)
    browser.close()
