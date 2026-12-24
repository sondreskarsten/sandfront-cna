"""Build one atlas edition and capture both full maps together. Requires the previous visual review."""
import sys, subprocess, json, hashlib, base64, struct, datetime, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parent
root=here.parent
history=here/'rounds'
history.mkdir(exist_ok=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
n=int(sys.argv[1])
def file(k,suffix):return history/f'{k:02d}.{suffix}'
session=root/'.claude'/'council'/'sessions'/f'sandfront-{n:02d}'
def council(stage):
    for role in ['architect','advocate','artisan']:
        p=session/f'{role}-{stage}.md'
        assert p.stat().st_size>90,p
        if stage=='audit':assert p.stat().st_mtime>=file(n,'json').stat().st_mtime
assert 1<=n<=9 and not file(n,'review.json').exists()
if n>=8:
    for stage in ['position','challenge','converge']:council(stage)
    assert (session/'plan.md').exists()
if len(sys.argv)>2:
    if n>=8:
        council('audit')
        assert (session/'decision.md').exists()
        meta=json.loads(file(n,'json').read_text())
        for k,name in [('game','Sandfront-3D.html'),('atlas','Sandfront-Atlas.html')]:
            assert meta[k]==sha(root/name)
        findings=[session/'plan.md']+[session/(r+'-audit.md') for r in ['architect','advocate','artisan']]+[session/'decision.md']
        file(n,'council.md').write_text('\n\n'.join(p.read_text(encoding='utf-8-sig') for p in findings),encoding='utf8')
        with zipfile.ZipFile(file(n,'build.zip'),'w',zipfile.ZIP_DEFLATED) as z:
            for name in ['Sandfront-3D.html','Sandfront-Atlas.html']:z.write(root/name,name)
            for p in sorted(session.glob('*.md')):z.write(p,'council/'+p.name)
            for ext in ['zoom.png','phone.png','board.png','embedded.png','json','zip','png']+(['deep.png','seam.png','four.png','malta.png'] if n==9 else []):
                p=file(n,ext)
                assert p.exists()
                z.write(p,p.name)
        with zipfile.ZipFile(file(n,'build.zip')) as z:assert z.testzip() is None
    assert file(n,'json').exists() and sha(file(n,'png'))==json.loads(file(n,'json').read_text())['map']
    file(n,'review.json').write_text(json.dumps(dict(reviewed=now(),notes=sys.argv[2],map=sha(file(n,'png'))),indent=2))
    print('Reviewed',n)
    sys.exit()

if n>1:
    prior=json.loads(file(n-1,'review.json').read_text())
    assert prior['notes'] and prior['map']==sha(file(n-1,'png'))
start=now()
subprocess.run(['node','theatre3d/build.mjs'],cwd=root,check=True)
built=now()
with zipfile.ZipFile(file(n,'zip'),'w',zipfile.ZIP_DEFLATED) as z:
    for f in sorted(here.iterdir()):
        if f.suffix in ['.js','.css','.mjs','.py','.json'] and f.name not in ['view.js','atlas-texture.js','elevation.js']:z.write(f,f.name)
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    p=browser.new_page(viewport={'width':1120,'height':1210})
    p.context.set_offline(True)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m: errors.append(m.text[:200]) if m.type=='error' else None)
    p.goto((root/'Sandfront-Atlas.html').as_uri())
    p.evaluate("document.fonts.ready")
    p.wait_for_function("()=>document.querySelectorAll('section canvas').length===2 && Array.from(document.querySelectorAll('section canvas')).every(c=>c.width>500&&c.getContext('2d').getImageData(20,20,1,1).data[3])")
    p.wait_for_timeout(160)
    p.screenshot(path=str(file(n,'ui.png')))
    url=p.evaluate("()=>window.printMap('both')")
    raw=base64.b64decode(url.split(',')[1])
    width,height=struct.unpack('>II',raw[16:24])
    assert width>=3300 and height>=3200 and len(raw)>5000000
    assert not errors,errors
    file(n,'png').write_bytes(raw)
    if n>=8:
        for mode,name in [('0','campaign'),('1','geographic')]:
            data=p.evaluate('m=>window.printMap(m)',mode)
            (here/(name+'-map.png')).write_bytes(base64.b64decode(data.split(',')[1]))
        (here/'comparison-print.png').write_bytes(raw)
    p.evaluate("""async url=>{const i=new Image();i.src=url;await i.decode();i.width=1120;i.style.display='block';document.body.replaceChildren(i)}""",url)
    p.locator('img').screenshot(path=str(file(n,'preview.png')))
    browser.close()
digest=sha(file(n,'png'))
if n>1:assert digest!=prior['map']
file(n,'json').write_text(json.dumps(dict(round=n,start=start,built=built,finished=now(),source=sha(file(n,'zip')),game=sha(root/'Sandfront-3D.html'),atlas=sha(root/'Sandfront-Atlas.html'),map=digest,width=width,height=height),indent=2))
print('PASS',n,width,height,digest)
