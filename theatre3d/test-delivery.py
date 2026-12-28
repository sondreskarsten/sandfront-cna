"""Launch an unconfigured loopback server, verify 3D controls and the fallback view."""
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright,expect
from test_september import axis_air
root=Path(__file__).resolve().parents[1]
code="""import {gameServer} from './server-3d.mjs'
const server=gameServer({})
server.listen(0,'127.0.0.1',()=>console.log(server.address().port))"""
proc=subprocess.Popen(['node','--input-type=module','-e',code],cwd=root,stdout=subprocess.PIPE,text=True)
errors=[]
try:
    port=int(proc.stdout.readline())
    url=f'http://127.0.0.1:{port}'
    with sync_playwright() as pw:
        for gpu in [True,False]:
            b=pw.chromium.launch(channel='chrome',headless=True,args=[] if gpu else ['--disable-webgl'])
            pg=b.new_page(viewport={'width':1320,'height':820})
            pg.set_default_timeout(90000)
            pg.on('pageerror',lambda error:errors.append(str(error)))
            pg.on('console',lambda m: errors.append(m.text[:300]) if 'Content Security Policy' in m.text else None)
            response=pg.goto(url)
            assert response.ok and 'script-src' in response.headers['content-security-policy']
            assert pg.request.get(url+'/api/status').ok
            assert pg.request.get(url+'/index.html').ok
            pg.get_by_test_id('scenario').select_option('campaign-game')
            pg.get_by_test_id('seed').fill('7')
            pg.get_by_test_id('deploy').click()
            layer=pg.get_by_test_id('terrain-3d')
            pg.locator('svg.map g.stack').first.wait_for(state='attached')
            axis_air(pg, 'campaign-game')
            save=lambda:pg.evaluate("localStorage.getItem('cna:autosave')")
            if gpu:
                pg.locator('.sf3-active').wait_for()
                before=save()
                assert before
                # After the September schedule, Axis assigns air first. Check
                # both stacks before and after the actual change of seat.
                actor=pg.locator('.sf-guide-title small')
                dock=pg.locator('.sf3-supply')
                axis=pg.locator('g.stack[data-stack="C4020"]')
                cw=pg.locator('g.stack[data-stack="C3922"]')
                expect(actor).to_contain_text('Axis')
                cw.click()
                expect(dock).to_be_hidden()
                axis.click()
                expect(dock).to_be_visible()
                expect(dock).to_have_attribute('data-hex','C4020')
                assert save()==before
                pg.get_by_test_id('support-end').click()
                expect(actor).to_contain_text('Commonwealth',timeout=30000)
                pg.wait_for_function("old=>localStorage.getItem('cna:autosave')!==old",arg=before)
                before=save()
                expect(dock).to_be_hidden()
                expect(dock).not_to_have_attribute('data-hex','C4020')
                axis.click()
                expect(dock).to_be_hidden()
                cw.click()
                expect(dock).to_be_visible()
                expect(dock).to_have_attribute('data-hex','C3922')
                pg.get_by_test_id('sf3-inspect').click()
                dlg=pg.locator('#sf3-dossier')
                expect(dlg).to_be_visible()
                expect(dlg.locator('.d-kit')).to_be_visible()
                pg.keyboard.press('ArrowRight')
                pg.keyboard.press('Escape')
                expect(dlg).not_to_be_visible()
                pg.get_by_test_id('sf3-tilt').click()
                expect(pg.get_by_test_id('sf3-tilt')).to_have_text('68°')
                pg.get_by_test_id('sf3-figures').click()
                expect(pg.get_by_test_id('sf3-figures')).to_have_text('Counters')
                assert save()==before
                print('PASS loopback server /api/status, original CSP, both supply views, handover, inspector, tilt, counters')
            else:
                expect(layer).to_be_disabled()
                expect(pg.locator('.sf3-surface')).to_be_hidden()
                pg.locator('g.stack[data-stack="C4020"]').click()
                before=save()
                pg.get_by_test_id('support-end').click()
                pg.wait_for_function("old=>localStorage.getItem('cna:autosave')!==old",arg=before)
                expect(pg.locator('.sf-guide-title small')).to_contain_text('Commonwealth')
                print('PASS WebGL disabled, fallback selection and actual air order')
            b.close()
    assert not errors,errors
finally:
    proc.terminate()
    proc.wait(timeout=10)
