"""A camera preference never adds an order. Run from the repository root."""
import sys, json, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
if out:
    out.mkdir(exist_ok=True, parents=True)
# Reproduce the first movement opening without clock edits. Compare the client's
# save with this same army after a manual completion of reserve designation.
setup = """
import {Game, LandOrders} from './land-runtime.mjs'
import {issue, view} from './tests/video-tools.mjs'
const g=Game.combinedWithReadings('campaign-game',7n,true,{})
LandOrders.deploy(g)
for(let n=0;n<100;n++){
  const v=view(g)
  if(v.clock.phase==='reserve-designation'&&!v.pending&&!v.support){
    const before=g.save()
    issue(g,v.to_act,'pass')
    if(view(g).clock.segment!=='movement'||view(g).pending)throw Error('Unexpected opening')
    console.log(JSON.stringify({before,after:g.save()}))
    break
  }
  issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
}
g.free()
"""
states = json.loads(subprocess.check_output(['node','--input-type=module','-'], input=setup.encode(), cwd=root))
flags = ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True,args=flags)
    for mode in ('guide','manual','interrupt'):
        page=browser.new_page(offline=True,viewport=dict(width=1440,height=900))
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        test=page.get_by_test_id
        page.set_default_timeout(45000)
        expect.set_options(timeout=25000)
        page.goto((root/'Sandfront-3D.html').as_uri())
        page.get_by_label('Load a save').set_input_files(dict(name='before.json',mimeType='application/json',buffer=states['before'].encode()))
        test('commanders').click()
        toggle=test('find-formation')
        expect(toggle).not_to_be_checked()
        if mode!='manual':
            toggle.check()
        test('run').click()
        if mode=='interrupt':
            # Hand the wheel to the player as the panel opens. A browser
            # round trip could otherwise arrive after the first preview.
            page.evaluate("""() => {
              const observer = new MutationObserver(() => {
                const next = document.querySelector('[data-testid="next-formation"]')
                if (!next) return
                observer.disconnect()
                window.dispatchEvent(new WheelEvent('wheel',{deltaY:1}))
              })
              observer.observe(document.body, {subtree:true,childList:true})
            }""")
        page.locator('[data-testid="phase-controls"] [data-order="pass"]').click()
        jump=test('next-formation')
        expect(jump).to_be_enabled()
        if mode=='guide':
            expect(test('sf3-plan')).to_be_visible()
            expect(page.locator('.sf3-perspective').first).to_be_visible()
            expect(jump).to_be_enabled()
        else:
            expect(test('sf3-plan')).to_be_hidden()
        page.wait_for_timeout(350)
        actual=page.evaluate("localStorage.getItem('cna:autosave')")
        assert actual==states['after'], mode
        if out:
            page.screenshot(path=out/(mode+'.png'))
        print('PASS',mode, 'one native Pass, same save as manual')
        assert not errors, errors
        page.close()
    browser.close()
