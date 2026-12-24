"""Generate both offline atlas layers after atlas-data.py."""
from pathlib import Path
import base64,subprocess,json
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parent
cache=here/'.gis'
def binary(name):return base64.b64encode((cache/(name+'.bin')).read_bytes()).decode()
subprocess.run(['node','node_modules/esbuild/bin/esbuild','bake.js','--bundle','--outfile=.gis/bake.js'],cwd=here,check=True)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page()
    page.context.set_offline(True)
    page.goto((here.parent/'Sandfront.html').as_uri())
    page.get_by_test_id('seed').fill('7')
    page.get_by_test_id('deploy').click()
    page.locator('svg.map g.stack').first.wait_for(state='attached')
    page.add_script_tag(path=str(cache/'bake.js'))
    layers=[]
    for reference in [False,True]:
        url=page.evaluate("opts=>window.paintAtlas(opts)",dict(reference=reference,d=binary('ground' if reference else 'warped'),w=binary('water') if reference else ''))
        assert url.startswith("data:image/webp")
        print(len(url))
        layers.append(url)
    (here/'atlas-texture.js').write_text('export default '+json.dumps(layers))
    browser.close()
