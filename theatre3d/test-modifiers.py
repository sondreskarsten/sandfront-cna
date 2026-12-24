"""Check optional ground layers offline in Chrome, without changing any campaign cell."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome",headless=True)
    page = browser.new_page()
    page.context.set_offline(True)
    source = (root/"ground-modifiers.js").read_text(encoding="utf-8-sig")
    page.add_script_tag(content=source.replace("export function ", "function "))
    page.evaluate("""() => {
        const keys=['lake','road','rail','track'], cells=new Map([['test',{x:0,z:0}]])
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=240
        const c=canvas.getContext('2d',{willReadFrequently:true})
        c.translate(120,120)
        c.scale(100,100)
        for(let angle=0;angle<6;angle++){
            const tiles=new Set()
            for(let mask=0;mask<16;mask++){
                const opts={angle}
                keys.forEach((key,i)=>opts[key]=!!(mask&(1<<i)))
                c.clearRect(-1.2,-1.2,2.4,2.4)
                paintModifiers(c,new Map([['test',opts]]),cells,0,0,3,3)
                const data=c.getImageData(0,0,240,240).data
                let painted=0
                for(let i=0;i<240*240;i++){
                    if(!data[i*4+3])continue
                    const x=Math.abs(i%240-119.5),z=Math.abs(Math.floor(i/240)-119.5)
                    if(x>88||z+x/Math.sqrt(3)>102)throw Error('Layer escaped its hex')
                    painted++
                }
                if(!!painted!==!!mask)throw Error('Missing or unexpected layer')
                tiles.add(canvas.toDataURL())
            }
            if(tiles.size!==16)throw Error('A combination was obscured at angle '+angle)
        }
    }""")
    browser.close()
print("PASS all 96 combinations and orientations, compositing and clipping")
