"""Capture the active presentation, verify the tactical input layer and export whole theatre maps."""
from pathlib import Path
import json,hashlib,base64,subprocess,time
from playwright.sync_api import sync_playwright,expect
here=Path(__file__).resolve().parent
root=here.parent
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
original=root/'Sandfront.html'
before=sha(original)
subprocess.run(['node','theatre3d/build.mjs'],cwd=root,check=True)
assert before==sha(original)
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',headless=True)
    p=b.new_page(viewport={'width':1440,'height':900})
    p.context.set_offline(True)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m: errors.append(m.text[:240]) if m.type=='error' else None)
    def shot(key):
        p.wait_for_timeout(400)
        p.screenshot(path=str(here/('world-'+key+'.png')))
    def goto(id):
        inp=p.locator('form.controls input')
        inp.fill(id);inp.press('Enter')
    def click(k):p.get_by_test_id(k).click()
    p.goto((root/'Sandfront-3D.html').as_uri())
    p.get_by_test_id('seed').fill('7')
    p.evaluate('document.fonts.ready')
    shot('menu')
    click('deploy')
    p.locator('.sf3-perspective').wait_for()
    save=lambda:p.evaluate("localStorage.getItem('cna:autosave')")
    start=save()
    assert start
    expect(p.get_by_test_id('sf3-grid')).to_have_attribute('aria-pressed','false')
    p.locator('.overview.sf3-relief').wait_for()
    shot('front')
    click('sf3-focus')
    p.locator('.sf3-expanded').wait_for()
    assert p.locator('.board.sf3-active').bounding_box()['width']>=1439
    p.mouse.move(0,0)
    shot('pano')
    goto('C0127')
    for i in range(3):p.get_by_role('button',name='Zoom in',exact=True).first.click()
    expect(p.locator('.sf3-facts')).to_be_hidden()
    expect(p.locator('.sf3-sides')).to_be_hidden()
    shot('spring')
    p.get_by_role('button',name='Front',exact=True).first.click()
    p.keyboard.press('Escape')
    expect(p.locator('.side.combined')).to_be_visible()
    goto('C4020')
    for i in range(3):p.get_by_role('button',name='Zoom in',exact=True).first.click()
    shot('close')
    click('sf3-tilt');click('sf3-tilt')
    goto('C4021')
    shot('sollum')
    goto('C4807')
    shot('port')
    click('sf3-tilt');click('sf3-camera')
    goto('E1730')
    shot('cairo')
    p.get_by_role('button',name='Front',exact=True).first.click()
    click('sf3-grid')
    shot('grid')
    click('sf3-grid');click('sf3-camera')
    p.set_viewport_size({'width':390,'height':844})
    p.get_by_role('button',name='Front',exact=True).first.click()
    shot('phone')
    click('sf3-focus')
    expect(p.locator('.side.combined')).to_be_hidden()
    shot('phone-pano')
    click('sf3-focus')
    expect(p.locator('.side.combined')).to_be_visible()
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert save()==start
    p.set_viewport_size({'width':1280,'height':1150})
    p.goto((root/'Sandfront-Atlas.html').as_uri())
    p.locator('[data-download]:enabled').wait_for()
    p.evaluate("document.fonts.ready")
    shot('atlas')
    for mode,name in [('both','comparison-print'),('0','campaign-map'),('1','geographic-map')]:
        data=base64.b64decode(p.evaluate('m=>window.printMap(m)',mode).split(',')[1])
        assert len(data)>1000000
        (here/(name+'.png')).write_bytes(data)
    p.goto((root/'Sandfront-Atlas.html').as_uri()+'#C4020')
    if p.locator('[data-probe]').count()==0:p.reload()
    expect(p.locator('[data-probe]')).to_have_value('C4020')
    shot('hex')
    assert not errors,errors
    b.close()
meta={f.name:sha(f) for f in [original,root/'Sandfront-3D.html',root/'Sandfront-Atlas.html',here/'comparison-print.png',here/'world-pano.png']}
(here/'world-build.json').write_text(json.dumps(meta,indent=2))
print('PASS offline launcher, panorama, projections, visible labels, phone, map pair, deep link and save integrity',meta)
