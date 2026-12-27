"""Exercise map-sized resource strips in an isolated, offline canvas."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page()
    page.context.set_offline(True)
    source = Path(__file__).with_name("unit-icons.js").read_text(encoding="utf8")
    page.add_script_tag(content=source.replace("export function drawKit", "function drawKit"))
    page.evaluate("""() => {
        const canvas = document.createElement('canvas')
        canvas.width=360
        canvas.height=130
        const c=canvas.getContext('2d',{willReadFrequently:true})
        c.lineWidth=7
        c.setLineDash([3,4])
        for(const w of [...Array.from({length:45},(_,i)=>64+i),188,218,292,338]){
            const h=Math.round(w*.29)
            const states=[null,false,0,.1,.25,.5,.75,17/18,1]
            const seen=Array.from({length:4},()=>new Set())
            for(const level of states){
                c.clearRect(0,0,360,130)
                // Water has only two known states. Readiness adds restricted.
                const water=typeof level==='number'&&level>0?1:level
                const shield=typeof level==='number'&&level>0&&level<1?.5:level
                drawKit(c,10+w/2,8+h/2,w,[level,water,level,shield])
                const pixels=c.getImageData(0,0,360,130).data
                let top=130,bottom=0
                for(let i=0;i<360*130;i++){
                    if(!pixels[4*i+3])continue
                    const x=i%360,y=Math.floor(i/360)
                    if(x<10||x>=10+w||y<8||y>=8+h)throw Error('Paint escaped bounds at '+w)
                    top=Math.min(y,top)
                    bottom=Math.max(y,bottom)
                }
                if(bottom-top+1!==h)throw Error('Unexpected height at '+w)
                for(let i=0;i<4;i++){
                    const tile=c.getImageData(10+Math.floor(w*i/4),8,Math.floor(w/4),h)
                    seen[i].add(tile.data.join(','))
                }
                if(!c.getTransform().isIdentity||c.lineWidth!==7||c.getLineDash().join()!=='3,4')
                    throw Error('Canvas state changed')
            }
            if(seen.map(s=>s.size).join()!=='9,4,9,5')throw Error('Indistinct states at '+w)
            // The under-issue warning must survive even a subpixel deficit.
            function sample(n){
                c.clearRect(0,0,360,130)
                drawKit(c,10+w/2,8+h/2,w,[n,0,n,0])
                return c.getImageData(10,8,w,h).data
            }
            const full=sample(1),low=sample(17/18)
            for(const i of [0,2]){
                let changed=0
                for(let y=Math.floor(.3*h);y<.7*h;y++){
                    for(let x=Math.floor(i*w/4);x<(i+1)*w/4;x++){
                        const offset=4*(y*w+x)
                        if(Math.abs(full[offset+2]-low[offset+2])>70)changed++
                    }
                }
                if(changed<3)throw Error('Missing below-issue warning at '+w)
            }
            if(w===292){
                // A clear water status is a tick inside an open drop. Sample
                // the space above the tick and the body of the tick itself.
                c.clearRect(0,0,360,130)
                drawKit(c,10+w/2,8+h/2,w,[1,1,1,1])
                function blue(x,y){
                    return c.getImageData(10+Math.floor(x*w/96),8+Math.floor(y*h/28),1,1).data[2]
                }
                if(blue(36.5,11.5)>100||blue(35.5,18.4)<150)
                    throw Error('Water status must not look like a full gauge')
                const empty=sample(0)
                for(const i of [0,1,2,3]){
                    const x=Math.floor((13.5+23*i)*w/96),y=Math.floor(24*h/28)
                    const rgb=empty.slice(4*(y*w+x),4*(y*w+x)+3)
                    const hasGauge=rgb.join()==='120,139,152'
                    if(hasGauge!==(i===0||i===2))
                        throw Error('Incorrect gauge for channel '+i)
                }
            }
        }
    }""")
    browser.close()
print("PASS unit icons, 49 widths, measured gauges, status shapes, 17/18 warning, exact bounds and canvas isolation")
