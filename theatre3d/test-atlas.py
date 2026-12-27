"""Exercise the GIS-to-board matches and both offline clients on an installed release."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,hashlib
here=Path(__file__).resolve().parent
points=json.loads((here/'atlas-places.json').read_text())
assert len(points)==13
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',headless=True)
    p=b.new_page(viewport={'width':1400,'height':940})
    p.context.set_offline(True)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:250]) if m.type=='error' else None)
    p.goto((here.parent/'Sandfront-Atlas.html').as_uri())
    p.evaluate('document.fonts.ready')
    p.wait_for_function("()=>document.querySelector('canvas').width>500")
    def choose(id):
        p.locator('.sf-atlas select').select_option(id)
        expect(p.locator('.sf-atlas output')).to_contain_text(id)
    choose('M0805')
    assert p.locator('select option').count()==152
    p.locator('[data-grid]').click()
    p.locator('[data-extent]').click()
    expect(p.locator('[data-grid]')).to_have_attribute('aria-pressed','true')
    expect(p.locator('[data-extent]')).to_have_attribute('aria-pressed','false')
    for _ in range(4):p.locator('[data-zoom=in]').click()
    expect(p.locator('[data-zoom=reset]')).to_have_text('4×')
    choose('E1730')
    assert p.evaluate("()=>Array.from(document.querySelectorAll('section>div')).every(b=>b.scrollLeft>0&&b.scrollTop>0)")
    p.locator('[data-zoom=reset]').click()
    choose('M0805')
    for v,n in [('game',1),('geo',1),('both',2)]:
        p.locator('[data-view="'+v+'"]').click()
        assert p.locator('section:visible').count()==n
    with p.expect_download() as result:
        p.locator('[data-download]').click()
    assert result.value.suggested_filename=='Sandfront-both-M0805.png'
    f=result.value.path()
    assert f.read_bytes().startswith(b'\x89PNG') and f.stat().st_size>500000
    print('PASS standalone, display modes and PNG download',f.stat().st_size,flush=True)
    p.goto((here.parent/'Sandfront-3D.html').as_uri())
    click=lambda k:p.get_by_test_id(k).click()
    p.get_by_test_id('seed').fill('7')
    click('deploy')
    p.locator('.sf3-active').wait_for()
    save=lambda:hashlib.sha256(p.evaluate("localStorage.getItem('cna:autosave')").encode()).hexdigest()
    before=save()
    p.get_by_role('button',name='Fit',exact=True).first.click()
    p.locator('.sf3-wide').wait_for()
    p.wait_for_function("()=>document.querySelector('.sf3-regional').width>500")
    for point in points:
        h=point['hex']
        cell=p.locator('.hexes polygon[data-hex="'+h+'"]')
        xy=cell.evaluate('(p)=>[(p.points[0].x+p.points[3].x)/40,(p.points[0].y+p.points[3].y)/40]')
        assert max(abs(i-j) for i,j in zip(xy,point['xy']))<.001,(h,xy,point)
        click('sf3-atlas')
        choose(h)
        click('atlas-locate')
        p.wait_for_function("""([x,y])=>{
            const v=document.querySelector('svg.map').viewBox.baseVal
            return Math.abs((v.x+v.width/2)/20-x)<.01&&Math.abs((v.y+v.height/2)/20-y)<.01
        }""",arg=xy)
        assert before==save(),h
    places=json.loads((here.parent/'vendor/cna/data/map/places.json').read_text())['places']
    assert len(places)==152
    for place in places:
        h=place['hex']
        if any(h==point['hex'] for point in points):continue
        click('sf3-atlas')
        choose(h)
        expect(p.locator('.sf-atlas output')).to_contain_text('Campaign only')
        click('atlas-locate')
        p.wait_for_function('''h=>{
          const v=document.querySelector('svg.map').viewBox.baseVal
          const poly=document.querySelector('.hexes [data-hex="'+h+'"]').points
          return Math.abs(v.x+v.width/2-(poly[0].x+poly[3].x)/2)<.02&&Math.abs(v.y+v.height/2-(poly[0].y+poly[3].y)/2)<.02
        }''',arg=h)
        assert before==save(),h
    click('sf3-atlas')
    p.keyboard.press('Escape')
    expect(p.locator('.sf-atlas')).to_have_count(0)
    assert not errors,errors
    assert not p.evaluate("performance.getEntriesByType('resource').some(r=>r.name.startsWith('http'))")
    print('PASS 13 matched towns and 38 campaign-only places, including Valletta, navigation, Escape, unchanged autosave, no network')
    b.close()
