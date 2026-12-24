"""Check the offline report against its machine-readable table with real browser inputs."""
from pathlib import Path
import csv,json,io
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parent.parent
def readcsv(file):
    with file.open('r',encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
rows=readcsv(base/'audit.csv')
claims=[r for r in rows if r['track']=='Video']
errors=[]
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',headless=True)
    for w,h in [(1340,877),(390,845)]:
        page=b.new_page(viewport={'width':w,'height':h})
        page.context.set_offline(True)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto((base/'audit.html').as_uri())
        results=page.locator('article')
        assert results.count()==len(claims)
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        assert results.locator('a').evaluate_all('list=>list.map(a=>a.href)')==[r['video'] for r in claims]
        page.locator('#tabs button.Conflict').click()
        assert results.count()==sum(r['result']=='Conflict' for r in claims)
        page.screenshot(path=base/'audit'/f'review-{w}.png')
        page.locator('#search').fill('evaporation')
        assert results.count()>0
        page.locator('#reset').click()
        page.locator('#search').fill('Valletta')
        assert results.count()>=2
        page.locator('button.snip').first.click()
        assert page.locator('dialog').is_visible() and len(page.locator('pre').inner_text())>20
        page.keyboard.press('Escape')
        page.locator('#reset').click()
        page.locator('#track').select_option('Correction')
        assert results.count()==len(rows)-len(claims)
        with page.expect_download() as event:page.locator('#download').click()
        assert readcsv(event.value.path())==[r for r in rows if r['track']=='Correction']
        page.locator('#reset').click()
        page.locator('#chapter').select_option(index=7)
        assert results.count()==sum(r['chapter']=='Naval Convoys, Store Expenditure' for r in claims)
        page.close()
    b.close()
assert not errors,errors
print('PASS browser filters, time links, mobile width, code viewer, correction export',len(rows))
