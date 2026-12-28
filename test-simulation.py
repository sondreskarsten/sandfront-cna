"""Checks the packaged browser client, locally served build and controllers."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parent
calls=[]
class Model(BaseHTTPRequestHandler):
    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        msg=json.loads(req['messages'][1]['content'])
        assert req['model']==msg['side']
        assert 'pieces' not in msg and 'rng' not in msg
        calls.append((msg['side'],msg['phase']))
        result={'ids':[msg['recommended']]}
        if msg['phase']=='convoys' and msg['recommended']=='campaign-dispatch-1-front':
            result={'ids':['campaign-dispatch-1-front','campaign-dispatch-2-front','campaign-end']}
        payload=json.dumps({'choices':[{'message':{'content':json.dumps(result)}}]}).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(payload)
    def log_message(self,*args):
        pass

def check(browser,base):
    errors=[]
    def page(w=1280,h=800):
        pg=browser.new_page(viewport={'width':w,'height':h},has_touch=w<500,is_mobile=w<500)
        pg.set_default_timeout(25000)
        pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' else None)
        return pg
    pg=page()
    pg.context.set_offline(True)
    pg.goto((root/'Sandfront.html').as_uri())
    click=lambda k:pg.get_by_test_id(k).click()
    order=lambda k:pg.locator('[data-order="'+k+'"]').first.click()
    saved=lambda:pg.evaluate("JSON.parse(localStorage.getItem('cna:autosave'))")
    def capture(name):
        if os.environ.get('SANDFRONT_CAPTURE')=='1':
            pg.evaluate('document.fonts.ready')
            pg.wait_for_timeout(400)
            pg.screenshot(path=str(Path(os.getenv('SANDFRONT_PROOF',root))/('Sandfront-'+name+'.png')))
    assert pg.get_by_test_id('scenario').locator('option').count()==9
    pg.get_by_test_id('seed').fill('7')
    capture('start')
    assert pg.get_by_test_id('combined').get_attribute('aria-pressed')=='true'
    click('deploy')
    pg.get_by_test_id('support').wait_for()
    assert saved()['combined'] and not saved()['modules']['abstract_supply']
    # Schedule convoys for turns 1 and 2 before either strategic air plan.
    booking=[[38,'axis','convoys',cmd] for cmd in ('dispatch-1-front','dispatch-2-front','end')]
    assert saved()['sandfront']['september_opening'] and 'Naval convoys' in pg.get_by_test_id('clock').inner_text()
    for n in range(1,len(booking)+1):
        click('staff-pick')
        pg.wait_for_function("n=>JSON.parse(localStorage.getItem('cna:autosave')).sandfront.actions.length===n",arg=n)
        assert saved()['sandfront']['actions']==booking[:n]
    assert 'Strategic air assignment' in pg.get_by_test_id('clock').inner_text()
    capture('combined')
    initial=saved()
    click('field-report')
    book=pg.get_by_test_id('field-book')
    book.wait_for()
    assert book.locator('[data-location]').count()>0
    capture('report')
    book.locator('[data-page="supplies"]').click()
    book.get_by_label('Search field report').fill('Tobruk')
    assert book.locator('[data-location]').count()==1
    book.locator('[data-location="C4807"]').click()
    assert saved()==initial
    assert 'ammo' in pg.get_by_test_id('support').inner_text()
    pg.locator('[data-port="C4807"]').click()
    assert 'Tobruk' in pg.locator('main.board').inner_text()
    pg.locator('.controls').get_by_text('Front',exact=True).click()
    click('overview')
    assert pg.get_by_test_id('overview').get_attribute('aria-expanded')=='false'
    click('overview')
    click('staff-pick')
    assert saved()['sandfront']['actions']==booking+[[38,'axis','air-plan','end']]
    # Continue with the game staff's plan into the first tactical air window.
    for _ in range(40):
        if pg.locator('.sf-guide h2').inner_text()=='Land support air':break
        if pg.get_by_test_id('staff-pick').count(): click('staff-pick')
        else:
            click('suggest')
            pg.locator('[data-suggestion]').first.click()
    pg.locator('[data-campaign^="sector."]').first.click()
    assert 'F · Land support air' in pg.get_by_test_id('clock').inner_text()
    assert saved()['sandfront']['air']['axis']['target']
    capture('target')
    click('staff-pick')
    pg.get_by_test_id('flight-line').first.wait_for(state='attached')
    snap=saved()
    assert snap['sandfront']['air']['axis']['orders']
    capture('air')
    pg.reload()
    click('continue')
    pg.get_by_test_id('flight-line').first.wait_for(state='attached')
    assert saved()==snap
    click('commanders')
    for seat in ['axis','cw']:pg.get_by_test_id('staff-'+seat).check()
    click('run')
    pg.get_by_test_id('support').wait_for(state='detached')
    assert saved()['clock']['phase']=='reserve-designation'
    assert 'G · reserve designation' in pg.get_by_test_id('clock').inner_text()
    assert not pg.get_by_test_id('pause-auto').count()
    order('pass')
    assert 'H · movement and combat' in pg.get_by_test_id('clock').inner_text()
    capture('combined-movement')
    print('PASS main campaign, air routes, restore, staff delegation and return of ground command',flush=True)
    pg.close()
    pg=page()
    pg.context.set_offline(True)
    pg.goto((root/'Sandfront.html').as_uri())
    pg.get_by_test_id('seed').fill('7')
    click('land-only')
    click('deploy')
    click('objectives')
    pg.locator('#sim-reference article').get_by_text('Graziani',exact=False).first.wait_for()
    pg.keyboard.press('Escape')
    click('suggest')
    pg.locator('[data-suggestion="first-axis"]').click()
    for _ in range(4):order('pass')
    assert 'G · movement and combat' in pg.get_by_test_id('clock').inner_text()
    for target in ('C4020','C4021'):
        # Click through the actual overlay by pointer at a hex's centre.
        rect=pg.locator('[data-hex='+target+']').first.bounding_box()
        pg.mouse.click(rect['x']+rect['width']/2,rect['y']+rect['height']/2)
        if target=='C4020':capture('preview')
    # The column stops before entry. The owner of the neighbouring
    # stack declares control, then the moving player orders another move.
    assert 'declare-zoc' in saved()['pending']
    guide=pg.locator('.sf-guide')
    assert guide.locator('h2').inner_text()=='Control at C3922'
    assert 'Clear the box to withhold control' in guide.inner_text()
    before=saved()
    guide.locator('.sf-guide-title button').click()
    assert '10.16' in pg.locator('#sim-reference [aria-current=true] small').inner_text()
    pg.keyboard.press('Escape')
    click('review-decision')
    assert pg.get_by_test_id('pending').evaluate('panel=>panel===document.activeElement')
    assert saved()==before
    order('declare-zoc')
    for target in ('C4020','C4021'):
        rect=pg.locator('[data-hex='+target+']').first.bounding_box()
        pg.mouse.click(rect['x']+rect['width']/2,rect['y']+rect['height']/2)
    assert 'reaction' in saved()['pending']
    assert guide.locator('h2').inner_text()=='React to movement'
    assert '8.5' in guide.locator('.sf-guide-title button').inner_text()
    assert 'fuel' in pg.get_by_test_id('log').inner_text()
    click('reference')
    pg.locator('#sim-reference input').first.fill('8.17')
    pg.locator('#sim-reference article').get_by_text('150%',exact=False).first.wait_for()
    capture('reference')
    pg.keyboard.press('Escape')
    snap=saved()
    with tempfile.TemporaryDirectory() as d:
        with pg.expect_download() as x: click('save')
        dest=Path(d)/'save.json'
        x.value.save_as(dest)
        assert json.loads(dest.read_text(encoding='utf8'))==snap
        pg.reload()
        click('demo')
        click('next-chapter')
        pg.locator('[aria-label="Walkthrough chapter"]').select_option(index=8)
        victory=pg.get_by_test_id('end-dialog')
        assert 'Axis tactical victory' in victory.inner_text()
        assert '–' in victory.inner_text() and '\u00e2\u20ac' not in victory.inner_text()
        capture('victory')
        assert saved()==snap
        click('end-close')
        pg.locator('[aria-label="Walkthrough chapter"]').select_option(index=3)
        pg.get_by_role('button',name='Take command',exact=False).click()
        assert len(saved()['log'])==76,len(saved()['log'])
        pg.reload()
        pg.get_by_label('Load a save').set_input_files(dest)
        pg.get_by_test_id('to-act').wait_for()
        assert saved()==snap
        pg.reload()
        click('continue')
        pg.get_by_test_id('to-act').wait_for()
        assert saved()==snap
    assert not pg.evaluate("performance.getEntriesByType('resource').some(r=>r.name.startsWith('http'))")
    print('PASS offline play, supply, reaction, rule corrections, victory walkthrough, takeover, export and reload',flush=True)
    pg.close()
    pg=page(390,844)
    pg.goto(base)
    click('land-only')
    click('new-game')
    pg.get_by_test_id('setup').wait_for()
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
    pg.get_by_role('button',name='Auto-deploy remaining forces').click()
    pg.locator('[data-order=declare-initiative]').first.wait_for()
    capture('mobile')
    click('commanders')
    for seat in ['axis','cw']:pg.get_by_test_id('seat-'+seat).select_option('model')
    click('run')
    for _ in range(100):
        if len(saved()['log'])>=59:break
        pg.wait_for_timeout(200)
    assert len(saved()['log'])>=59,(calls,errors,pg.locator('body').inner_text()[:450])
    click('pause-auto')
    assert [c[0] for c in calls[:3]]==['axis','axis','cw'],calls
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
    print('PASS local server, mobile controls, manual setup, both mock controllers and pause',flush=True)
    pg.close()
    calls.clear()
    pg=page(390,844)
    pg.goto(base)
    pg.get_by_test_id('seed').fill('7')
    click('deploy')
    pg.get_by_test_id('support').wait_for()
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
    capture('combined-mobile')
    click('field-report')
    book=pg.get_by_test_id('field-book')
    book.locator('[data-page="air"]').click()
    assert book.evaluate('e=>e.scrollWidth<=e.clientWidth')
    capture('report-mobile')
    book.get_by_label('Close field report').click()
    click('commanders')
    for seat in ['axis','cw']:pg.get_by_test_id('seat-'+seat).select_option('model')
    click('run')
    # One model reply books both turns. Wait for the Commonwealth air order.
    pg.wait_for_function("""()=>JSON.parse(localStorage.getItem('cna:autosave')).sandfront.actions
        .some(a=>a[1]==='cw'&&a[2]==='air-plan')""",timeout=30000)
    click('pause-auto')
    assert {s for s,_ in calls}=={'axis','cw'},(calls,errors)
    assert calls[:3]==[('axis','convoys'),('axis','air-plan'),('cw','air-plan')],calls
    assert saved()['sandfront']['actions'][:5]==booking+[
        [38,'axis','air-plan','end'],[38,'cw','air-plan','assign.home']]
    assert not pg.locator('[role=alert]').count(),pg.locator('[role=alert]').all_text_contents()
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
    print('PASS mobile combined play with both remote seats using two simulated model identities',flush=True)
    pg.close()
    assert not errors,errors

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Model) as mock:
        threading.Thread(target=mock.serve_forever,daemon=True).start()
        env={k:v for k,v in os.environ.items() if not k.upper().startswith('SANDFRONT_')}
        env.update(SANDFRONT_URL='http://127.0.0.1:'+str(mock.server_port)+'/v1',
                   SANDFRONT_AXIS_MODEL='axis',SANDFRONT_ALLIES_MODEL='cw')
        launch="import {gameServer} from './server.mjs';const s=gameServer();s.listen(0,'127.0.0.1',()=>console.log(s.address().port))"
        proc=subprocess.Popen(['node','--input-type=module','-e',launch],cwd=root,env=env,stdout=subprocess.PIPE,text=True)
        try:
            url='http://127.0.0.1:'+proc.stdout.readline().strip()+'/'
            with sync_playwright() as p:
                b=p.chromium.launch(channel='chrome',headless=True)
                check(b,url)
                b.close()
        finally:
            proc.terminate()
            proc.wait()
            mock.shutdown()
