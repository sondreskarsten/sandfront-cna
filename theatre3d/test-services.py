"""Render actual orders offline. Optionally test an extracted distribution."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parent
out=Path(sys.argv[1]) if len(sys.argv)>1 else root
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 errors=[]
 def shot(name):
    p.mouse.move(0,0)
    p.wait_for_timeout(450)
    p.screenshot(path=str(out/('service-'+name+'.png')))
 def tab(branch):
    p.locator('[data-branch="'+branch+'"]').click()
    expect(panel).to_be_visible()
 def choose(unit):
    panel.locator('[data-list]').click()
    panel.locator('[data-piece="'+unit+'"]').click()
    expect(panel).to_have_attribute('data-unit',unit)
 def inspect(name):
    panel.locator('button[data-status]').click()
    expect(p.locator('.d-service .d-kit')).to_be_visible()
    expect(p.locator('.d-fallback')).to_be_hidden()
    shot(name+'-inspect')
    p.keyboard.press('Escape')
 def load(name):
    global p,panel,before
    p=b.new_page(viewport={'width':1440,'height':900})
    p.context.set_offline(True)
    p.set_default_timeout(8500)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' or m.type=='warning' and 'Service status' in m.text else None)
    p.goto((root.parent/'Sandfront-3D.html').as_uri())
    data=root/('service-'+name+'.json')
    p.get_by_label('Load a save').set_input_files(str(data))
    p.locator('.sf3-perspective').wait_for()
    panel=p.locator('.sf3-supply')
    before=p.evaluate("localStorage.getItem('cna:autosave')")
    assert before==data.read_text()
 def done():
    assert not errors,errors
    assert before==p.evaluate("localStorage.getItem('cna:autosave')")
    p.close()
 def zoom():
    for _ in range(3):p.get_by_label('Zoom in',exact=True).click()
 try:
    load('opening')
    shot('opening')
    tab('air')
    choose('A22')
    shot('base')
    inspect('base')
    tab('navy')
    shot('tripoli')
    inspect('tripoli')
    done()
    for name,unit in [('cargo','ship:axis:a'),('air','A7'),('sea','ship:cw:barham'),('assigned','A7'),('port','ship:axis:a'),('fleet','ship:cw:barham')]:
        load(name)
        tab('air' if unit=='A7' else 'navy')
        choose(unit)
        zoom()
        shot(name)
        inspect(name)
        if name in ('air','fleet','cargo'):
            panel.locator('[data-list]').click()
            shot(name+'-roster')
            p.keyboard.press('Escape')
            p.set_viewport_size({'width':390,'height':844})
            panel.locator('[data-location]').click()
            shot(name+'-phone')
            inspect(name+'-phone')
            p.set_viewport_size({'width':844,'height':390})
            shot(name+'-short')
        print('PASS',name,panel.inner_text()[:120],flush=True)
        done()
 except Exception:
    print(errors,flush=True)
    shot('diagnostic')
    raise
 finally:b.close()
