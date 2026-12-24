"""Print camera for the original game models. Browser renders to JPEG directly."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import subprocess,struct,sys,base64
D=Path(__file__).resolve().parent
R=D.parents[1]
subprocess.run([str(R/'theatre3d/node_modules/.bin/esbuild.cmd'),'camera.js','--bundle','--format=iife','--outfile=build.js','--log-level=error'],cwd=D,check=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 p=b.new_page(viewport={'width':1748,'height':1181})
 p.on('pageerror',lambda e:print(e))
 p.on('console',lambda e:print(e.text[:300]) if e.type in ['error','log'] else None)
 p.context.set_offline(True)
 p.goto((R/'Sandfront-3D.html').as_uri())
 p.get_by_label('Load a save').set_input_files(str(R/'theatre3d/service-opening.json'))
 p.locator('.sf3-active').wait_for()
 p.add_script_tag(path=str(D/'build.js'))
 dev=p.context.new_cdp_session(p)
 for i in sys.argv[1:] or ['1','2','3']:
    p.evaluate('i=>postcard(i)',int(i))
    p.wait_for_timeout(170)
    raw=base64.b64decode(dev.send('Page.captureScreenshot',{'format':'jpeg','quality':99})['data'])
    # Only set the print resolution field. All pixels come from the game camera.
    jfif=b'JFIF\0\x01\x01\x01'+struct.pack('>HH',300,300)+b'\0\0'
    raw=raw[:2]+b'\xff\xe0\x00\x10'+jfif+raw[20 if raw[6:11]==b'JFIF\0' else 2:]
    (D.parent/('0'+i+'-'+['','Coast-Road','Desert-Column','Mediterranean'][int(i)]+'.jpg')).write_bytes(raw)
    dev.send('Emulation.setPageScaleFactor',{'pageScaleFactor':1})
    thumb=dev.send('Page.captureScreenshot',{'format':'jpeg','quality':94,'clip':{'x':0,'y':0,'width':1748,'height':1181,'scale':.5}})
    (D/('proof'+i+'.jpg')).write_bytes(base64.b64decode(thumb['data']))
    print('Rendered',i,flush=True)
 b.close()
