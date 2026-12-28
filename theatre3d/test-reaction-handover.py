"""Use games exported by REACTION_SAVES via tests/reaction-handover.mjs."""
from pathlib import Path
import subprocess,sys
from playwright.sync_api import sync_playwright,expect

root = Path(__file__).resolve().parents[1]
folder = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:
    out.mkdir(exist_ok=True, parents=True)
flags = ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
answer = """
import {Game} from './land-runtime.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const game=Game.load(readFileSync(process.argv[2],'utf8'))
assert.deepEqual(JSON.parse(game.apply('cw',JSON.stringify('pass'))),{ok:[]})
process.stdout.write(game.save())
game.free()
"""
expected = subprocess.check_output(['node','--input-type=module','-',str(folder/'cw-empty.json')],
                                   cwd=root,input=answer.encode()).decode()

def exercise(browser, name):
    page=browser.new_page(offline=True,viewport=dict(width=1440,height=900))
    test=page.get_by_test_id
    page.set_default_timeout(45000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    save=lambda:page.evaluate("localStorage.getItem('cna:autosave')")
    before=(folder/(name+'.json')).read_text(encoding='utf8')
    try:
        page.goto((root/'Sandfront-3D.html').as_uri())
        page.get_by_label('Load a save').set_input_files(folder/(name+'.json'))
        expect(page.locator('.sf3-perspective')).to_be_visible()
        test('commanders').click()
        expect(test('skip-reactions')).to_have_count(0)
        test('seat-'+('axis' if name.startswith('cw-') else 'cw')).select_option('bot')
        test('find-formation').check()
        expect(test('skip-reactions')).to_be_checked()
        if name=='cw-empty':
            test('skip-reactions').uncheck()
        test('pace').select_option(label='1 second')
        test('run').click()
        expect(test('pause-auto')).to_have_count(0)
        page.wait_for_timeout(1200)
        assert save()==before
        expect(test('sf3-way')).to_be_hidden()
        expect(test('lane-strip')).to_be_hidden()
        if name.endswith('available'):
            loc='C3520' if name.startswith('cw-') else 'C3821'
            expect(test('sf3-plan')).to_contain_text(loc)
            expect(test('sf3-plan')).to_contain_text('Preview reaction')
            expect(page.locator('.sf-guide')).to_contain_text('React from '+loc)
            test('sf3-plan').click()
            expect(test('sf3-choice')).to_be_visible()
            test('sf3-cancel').click()
            assert save()==before
        else:
            expect(test('sf3-plan')).to_be_hidden()
        if name=='cw-empty':
            page.reload()
            test('continue').click()
            test('commanders').click()
            expect(test('skip-reactions')).not_to_be_checked()
            test('skip-reactions').check()
            # Pause the next controller on handover, before a slow renderer
            # can complete a second computer action between test calls.
            page.evaluate("""() => {
              const observer = new MutationObserver(() => {
                const watch=document.querySelector('[data-testid=watch-phase]')
                const button=document.querySelector('[data-testid=pause-auto]')
                if (!watch || button?.textContent.trim()!=='Pause') return
                observer.disconnect()
                button.click()
              })
              observer.observe(document.body,{childList:true,subtree:true})
            }""")
            test('run').click()
            expect(test('watch-phase')).to_be_visible()
            expect(test('take-seat')).to_be_visible()
            assert save()==expected
            expect(test('log-entries')).to_contain_text('no legal reaction move')
        if out and name in ('cw-empty','cw-available'):
            page.screenshot(path=out/(name+'.png'))
        assert not errors,errors
        print('PASS',name,'native default matched' if name=='cw-empty' else 'manual reaction retained')
    except Exception:
        if out:
            page.screenshot(path=out/'reaction-error.png')
        print(name,errors,page.locator('.sf-guide').inner_text(timeout=3000)[:390])
        raise
    finally:
        page.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True,args=flags)
    expect.set_options(timeout=18000)
    for name in ['cw-empty','cw-available','axis-multiple','cw-multiple','axis-available']:
        exercise(browser,name)
    browser.close()
