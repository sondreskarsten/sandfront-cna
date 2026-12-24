"""Refresh the campaign texture from the play material, retaining the geographic reference."""
from pathlib import Path
import tempfile,subprocess,json
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
    script=Path(td)/'world.js'
    subprocess.run(['node','node_modules/esbuild/bin/esbuild','world-bake.js','--bundle','--outfile='+str(script)],cwd=here,check=True)
    b=pw.chromium.launch(channel='chrome',headless=True)
    p=b.new_page(viewport={'width':1440,'height':650})
    p.context.set_offline(True)
    errors=[]
    p.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' else None)
    p.goto((here.parent/'Sandfront.html').as_uri())
    p.get_by_test_id('seed').fill('7')
    p.get_by_test_id('deploy').click()
    p.locator('svg.map g.stack').first.wait_for(state='attached')
    p.add_script_tag(path=str(script))
    url=p.evaluate("window.campaignPlate()")
    assert len(url)>350000 and not errors,errors
    p.locator("body>canvas").screenshot(path=str(here/'world-plate.png'))
    data=json.loads((here/'atlas-texture.js').read_text().split('export default ')[1])
    (here/'world-texture.js').write_text('export default '+json.dumps([url,data[1]]))
    b.close()
    print('Rendered',len(url),'characters')
