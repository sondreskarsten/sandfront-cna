"""Offline desktop regression for a rail cut between two crowded stacks.

After a 3D build, run python theatre3d/test-works-markers.py [capture-dir] [build] [seed].
"""
from pathlib import Path
import sys

from playwright.sync_api import TimeoutError as PlaywrightTimeout, expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
SEED = int(sys.argv[3]) if len(sys.argv) > 3 else 7
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

# Observe the actual final canvas draw. For a count, pennant() adds seven
# pixels plus half its untrimmed count width to reach the fly. Include the
# seal on the other end, which is what the neighbouring red X used to cover.
OBSERVE = """() => {
  const proto=CanvasRenderingContext2D.prototype, clear=proto.clearRect, fill=proto.fillText
  window.reports=[]
  proto.clearRect=function(...args){
    if(this.canvas.classList.contains('sf3-tags')) window.reports=[]
    return clear.apply(this,args)
  }
  proto.fillText=function(text,x,y,maxWidth){
    if(this.canvas.classList.contains('sf3-tags') && /^(×\\d+|!\\??)$/.test(text)){
      const board=this.canvas.closest('.board').getBoundingClientRect()
      const m=this.getTransform(), k=board.width/this.canvas.width, warning=text.startsWith('!')
      const a=warning?text.length*4.5+3:x+7+(maxWidth+2)/2+2
      const b=warning?8:parseFloat(this.font.match(/[.\\d]+px/)[0])/2+5
      const cx=board.left+(m.e+(warning?x*m.a:0))*k, cy=board.top+(m.f+(warning?y*m.d:0))*k
      window.reports.push({text,left:cx-a,top:cy-b,right:cx+a,bottom:cy+b})
    }
    return fill.apply(this,arguments)
  }
}"""


# Canvas labels can be painted before the SVG's rail cuts reach their final
# projection. Sample the actual count, warning, pointer targets and camera
# together over three animation frames. The board stops repainting at rest.
FRAME = """() => {
  const map=document.querySelector('[data-testid=map]')
  const cuts=Array.from(document.querySelectorAll('[data-testid=works-marker] circle'), el=>{
    const {left,top,right,bottom}=el.getBoundingClientRect()
    const x=(left+right)/2, y=(top+bottom)/2
    const site=document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex
    return {site,x,y,left,right,top,bottom}
  })
  const reports=window.reports
  const stack=reports.find(r=>r.text==='×18')
  if (!map || document.fonts.status!=='loaded' || cuts.length!==3 ||
      !cuts.every(m=>m.site && m.right>m.left && m.bottom>m.top) || !stack ||
      !reports.some(r=>r.text.startsWith('!') && Math.abs(r.left-stack.right)<5 &&
                       Math.abs(r.top-stack.top)<15)) {
    window.cameraSample=null
    return false
  }
  const key=JSON.stringify([map.dataset.scale,map.getAttribute('viewBox'),cuts,reports])
  const frames=window.cameraSample?.key===key ? window.cameraSample.frames+1 : 1
  window.cameraSample={key,frames}
  return frames>=3 && {cuts,reports}
}"""


def check(page, zoom):
    page.evaluate("window.cameraSample=null")
    try:
        sample = page.wait_for_function(FRAME, polling='raf', timeout=20000).json_value()
    except PlaywrightTimeout as error:
        if OUT:
            OUT.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=OUT / f'works-{SEED}-{zoom}-unsettled.png')
        raise AssertionError((zoom, 'No stable ×18 and warning', page.evaluate('window.reports'))) from error
    reports, cuts = sample['reports'], sample['cuts']
    if OUT:
        OUT.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=OUT / f'works-{SEED}-{zoom}.png')
    counts = {r['text'] for r in reports}
    assert {'×8', '×14', '×18', '×21'} <= counts, counts
    # A fallback must draw the complete report once even in close quarters.
    stack, = [r for r in reports if r['text'] == '×18']
    assert any(r['text'].startswith('!') and abs(r['left']-stack['right']) < 5
               and abs(r['top']-stack['top']) < 15 for r in reports), reports
    assert {m['site'] for m in cuts} == {'D3133', 'E3001', 'E3101'}, cuts
    for cut in cuts:
        for r in reports:
            assert (r['left'] >= cut['right'] or r['right'] <= cut['left']
                    or r['top'] >= cut['bottom'] or r['bottom'] <= cut['top']), (cut, r)
        page.mouse.move(cut['x'], cut['y'])
        facts = page.locator('.sf3-facts')
        expect(facts).to_be_visible()
        expect(facts).to_have_attribute('data-hex', cut['site'])
        expect(facts).to_contain_text('Rail line cut')
    if OUT and zoom == 'near':
        page.screenshot(path=OUT / f'works-{SEED}-hover.png', clip=page.locator('.sf3-facts').bounding_box())
    print('seed', SEED, 'zoom', zoom, '×18 bounds', stack, 'rail cuts', [m['site'] for m in cuts])
    return next(m for m in cuts if m['site'] == 'E3101')


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    page = browser.new_page(viewport={'width': 1366, 'height': 768}, offline=True)
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(f'({OBSERVE})()')
    page.goto(BUILD.as_uri())
    ui = page.get_by_test_id
    ui('player-side').select_option('cw')
    ui('scenario').select_option('the-long-retreat')
    ui('seed').fill(str(SEED))
    ui('play').click()
    expect(page.locator('.sf-guide-title small')).to_have_text('Commonwealth · Human', timeout=180000)
    expect(ui('clock')).to_contain_text('organisation')
    page.locator('.sf3-perspective').wait_for()
    save = page.evaluate("localStorage.getItem('cna:autosave')")
    assert save
    check(page, 'front')
    old_scale = float(ui('map').get_attribute('data-scale'))
    page.evaluate("window.reports=[]")
    page.get_by_label('Zoom in', exact=True).click()
    expect(page.locator('.sf3-facts')).to_be_hidden()
    page.wait_for_function("s=>+document.querySelector('[data-testid=map]').dataset.scale>s", arg=old_scale)
    near = check(page, 'near')
    page.mouse.click(near['x'], near['y'])
    expect(ui('stack-panel').locator('.hex')).to_have_text('E3101')
    expect(ui('network-status')).to_have_text('Rail line cut')
    if OUT:
        page.screenshot(path=OUT / f'works-{SEED}-selected.png', clip=ui('network-status').bounding_box())
    assert page.evaluate("localStorage.getItem('cna:autosave')") == save
    assert not errors, errors
    print('E3101 selected, rail cut confirmed, autosave unchanged')
    browser.close()
