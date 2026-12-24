"""Optional end-to-end test using Python Playwright and installed Chrome."""
import json
import os
from pathlib import Path
from time import monotonic
import subprocess
import threading
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
requests = []

class Model(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        brief = json.loads(body['messages'][1]['content'])
        requests.append((body['model'], brief['ply']))
        actions = (['X2.move.F8', 'X1.move.G5', 'end']
                   if not brief['ply'] else ['end'])
        assert set(actions) <= set(brief['legal'])
        data = json.dumps({'choices': [{'message': {'content': json.dumps({'ids': actions})}}]}).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self,*args):
        pass

def verify(browser, url):
    url=url.rstrip('/')+'/'
    pg = browser.new_page(viewport={'width':1366,'height':768})
    errors = []
    pg.on('pageerror', lambda e: errors.append(e.stack or str(e)))
    pg.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    pg.set_default_timeout(4500)
    pg.goto(url+'classic.html')
    click = lambda key: pg.locator('[data-act="'+key+'"]:visible').last.click()
    cell = lambda key: pg.locator('[data-hex="'+key+'"]').click()
    state = lambda: pg.evaluate("JSON.parse(localStorage.getItem('sandfront:1')).s")
    def wait_until(check):
        deadline=monotonic()+7
        while not check(state()):
            assert monotonic()<deadline,(requests,errors,pg.locator('#modal').inner_text())
            pg.wait_for_timeout(35)
    def choose(axis,allies):
        pg.select_option('#role_axis',axis)
        pg.select_option('#role_allies',allies)
    def fresh(axis,allies):
        click('menu')
        click('new')
        choose(axis,allies)
        pg.fill('#seed','1942')
        click('start')
    assert pg.locator('.counter').count()==14
    cell('F6')
    assert state()['history']==['X1.move.F6']
    cell('G7')
    assert 'Return damage' in pg.locator('#modal').text_content()
    assert pg.locator('#modal .fighter .specimen').count()==2
    click('confirm')
    assert state()['units'][0]['hp']==8
    click('undo')
    assert state()['cp']==6
    click('undo')
    assert state()['history']==[]
    pg.locator('[data-hex="E5"]').focus()
    for key in ['ArrowDown','ArrowRight','Enter','ArrowDown','Enter']:
        pg.keyboard.press(key)
    assert state()['history']==['X1.move.F6']
    assert 'Return damage' in pg.locator('#modal').text_content()
    pg.keyboard.press('Escape')
    click('undo')
    assert state()['history']==[]
    print('PASS keyboard movement and attack preview',flush=True)
    click('air')
    cell('G7')
    click('confirm')
    assert state()['airUsed']
    pg.wait_for_timeout(1170)
    assert pg.locator('#effects > *').count()==0
    click('forces')
    click('select:X2')
    cell('F8')
    assert state()['owner']['F8']=='axis'
    click('objectives')
    click('locate:H5')
    click('unit')
    click('layers')
    pg.check('[data-layer=supply]')
    assert pg.locator('#lines polygon').count()>70
    click('layers')
    click('in')
    click('fit')
    click('manual')
    click('page:3')
    assert 'Stockpiles' in pg.locator('#modal').inner_text()
    pg.keyboard.press('Escape')
    before=state()
    click('log')
    click('review:1')
    assert pg.locator('#scrub').input_value()=='1'
    click('exitReplay')
    assert state()==before
    click('journal')
    assert pg.locator('.chronicle').count()==7
    click('chapter:timeline/6')
    assert 'Ruweisat Ridge' in pg.locator('.journal-entry').inner_text()
    click('chapter:places')
    assert pg.locator('.directory').count()==8
    click('chapter:places/H5')
    click('find:H5')
    assert pg.locator('#locator .locator-halo').count()==1
    pg.keyboard.press('i')
    assert pg.locator('.directory').count()==14
    click('chapter:formations/B6')
    assert 'Free French' in pg.locator('.journal-entry').inner_text()
    click('showunit:B6')
    assert 'Free French' in pg.locator('#sheet h1').inner_text()
    assert state()==before
    click('legend')
    click('close')
    print('PASS event replay, timeline, places, unit guide, map location and preserved live state',flush=True)
    click('menu')
    with pg.expect_download() as receipt:
        click('save')
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'save.json'
        receipt.value.save_as(path)
        assert json.loads(path.read_text(encoding='utf8'))==before
        click('close')
        fresh('human','human')
        click('end')
        assert state()['side']=='allies'
        click('end')
        assert state()['turn']==2
        click('menu')
        pg.locator('#import').set_input_files(path)
        pg.wait_for_selector('#modal',state='hidden')
        assert state()==before
    pg.reload()
    assert state()==before
    click('menu')
    click('sample')
    click('replayPlay')
    pg.locator('#scrub').evaluate("(el)=>{el.value=el.max;el.dispatchEvent(new Event('input',{bubbles:true}))}")
    assert '121 / 121' in pg.locator('#controls').inner_text()
    assert '80' in pg.locator('#scores').inner_text()
    click('back')
    click('forward')
    click('exitReplay')
    assert state()==before
    print('PASS move, battle, undo, air, capture, layers, hot seat, save/load, manual and replay',flush=True)
    fresh('json','json')
    click('orders')
    brief=json.loads(pg.locator('#brief').input_value().split('\n',1)[1])
    assert isinstance(brief['legal'],dict) and 'X2.move.F8' in brief['legal']
    pg.fill('#ids','{"side":"allies","turn":1,"ply":0,"ids":["end"]}')
    click('submit')
    assert 'Stale side' in pg.locator('#formError').inner_text() and state()['history']==[]
    pg.fill('#ids','{"ids":["X2.move.F8","end","end"]}')
    click('submit')
    assert pg.locator('#formError').inner_text() and state()['history']==[]
    pg.fill('#ids','{"side":"axis","turn":1,"ply":0,"ids":["X2.move.F8","end"]}')
    click('submit')
    assert state()['side']=='allies' and state()['owner']['F8']=='axis'
    print('PASS pasted agent orders, atomic rejection',flush=True)
    fresh('model','model')
    wait_until(lambda s:len(s['history'])==1)
    click('pause')
    assert requests==[('West',0)]
    click('log')
    click('close')
    click('step')
    assert len(state()['history'])==2 and len(requests)==1
    click('step')
    click('pause')
    wait_until(lambda s:s['turn']==2)
    click('pause')
    assert requests==[('West',0),('East',3)],requests
    print('PASS two chat endpoints via mock, pause, logs and single-step',flush=True)
    fresh('bot','bot')
    click('speed')
    click('speed')
    pg.wait_for_selector('.final',timeout=55000)
    outcome=state()
    assert outcome['over'] and outcome['turn']<=18
    click('replay')
    click('exitReplay')
    assert state()==outcome
    click('result')
    click('close')
    print('PASS complete autonomous campaign:',outcome['over'],len(outcome['history']),flush=True)
    assert not errors,errors
    pg.close()
    for w,h in [(390,844),(768,1024),(1280,720),(1440,900),(1920,1080)]:
        pg=browser.new_page(viewport={'width':w,'height':h},is_mobile=w<500,has_touch=w<500)
        pg.goto(url+'classic.html')
        pg.evaluate('document.fonts.ready')
        assert pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),w
        assert pg.locator('.counter').count()==14
        if w<500:
            pg.locator('[data-hex=F6]').tap()
            assert state()['history']==['X1.move.F6']
        click('fit')
        assert pg.evaluate("""[...document.querySelectorAll('#hits polygon')].every(h=>{
        const r=h.getBoundingClientRect()
        return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===h
        })"""),('blocked hex',w,h)
        click('journal')
        assert pg.evaluate("document.querySelector('.modalbody').scrollWidth<=document.querySelector('.modalbody').clientWidth"),w
        click('close')
        pg.close()
    print('PASS phone touch, tablet, 720p, laptop and wide desktop layouts',flush=True)
    pg=browser.new_page()
    pg.context.set_offline(True)
    pg.goto((root/'Sandfront.html').as_uri()+'#classic')
    pg.keyboard.press('j')
    assert pg.locator('.chronicle').count()==7
    assert pg.evaluate("""async () => {
        const artwork = el => getComputedStyle(document.querySelector(el)).backgroundImage
        const src = artwork('.frontispiece')
        if (!src.startsWith('url("data:image/png') || src !== artwork('.journal-thumb')) return false
        const img = new Image()
        img.src = src.slice(5,-2)
        await img.decode()
        return img.naturalWidth > 1000
    }""")
    assert not pg.evaluate("performance.getEntriesByType('resource').some(r=>r.name.startsWith('http'))")
    pg.close()
    print('PASS standalone journal and panorama with networking disabled',flush=True)

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Model) as service:
        threading.Thread(target=service.serve_forever,daemon=True).start()
        env={k:v for k,v in os.environ.items() if not k.upper().startswith('SANDFRONT_')}
        env.update(SANDFRONT_URL=f'http://127.0.0.1:{service.server_port}/v1',SANDFRONT_AXIS_MODEL='West',SANDFRONT_ALLIES_MODEL='East')
        script="import {gameServer} from './server.mjs';const s=gameServer();s.listen(0,'127.0.0.1',()=>console.log(s.address().port));"
        server=subprocess.Popen(['node','--input-type=module','-e',script],cwd=root,env=env,stdout=subprocess.PIPE,text=True)
        try:
            port=int(server.stdout.readline())
            with sync_playwright() as p:
                browser=p.chromium.launch(channel='chrome',headless=True)
                verify(browser,'http://127.0.0.1:'+str(port))
                browser.close()
        finally:
            server.terminate()
            server.wait()
            service.shutdown()
