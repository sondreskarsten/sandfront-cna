"""Check sequential completion, publish full maps and assemble a visual review archive."""
import json,hashlib,zipfile,shutil,html
from pathlib import Path
base=Path(__file__).resolve().parent
history=base/'rounds'
titles=['Orientation and labels','Roads, rail and tracks','Nile and Delta channels','Sites and playable edge','Mainland extent','Linked zoom and site key','Selected location and export','Terrain and marked sides','Six approaches to a hex']
if not (history/'09.review.json').exists():titles.pop()
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
last=''
images=[]
items=[]
files=[]
for i,title in enumerate(titles,1):
    key=f'{i:02d}'
    def f(kind):return history/(key+'.'+kind)
    meta=json.loads(f('json').read_text())
    review=json.loads(f('review.json').read_text())
    assert last<meta['start']<meta['built']<meta['finished']<review['reviewed']
    last=review['reviewed']
    assert sha(f('png'))==meta['map']==review['map']
    assert sha(f('zip'))==meta['source']
    assert meta['map'] not in images
    images.append(meta['map'])
    files.extend(f(k) for k in ('png','preview.png','review.json','json','zip'))
    items.append(f'<article id="r{i}"><h2>{key} &nbsp; {title}</h2><p>{html.escape(review["notes"])}</p><a href="{key}.png"><img src="{key}.preview.png" alt="{title}"></a><p><a href="{key}.png">Full pair · {meta["width"]} × {meta["height"]}</a> &nbsp; <a href="{key}.json">Build record</a> &nbsp; <a href="{key}.zip">Source snapshot</a></p></article>')
    if i>=8:
        files.extend(f(k) for k in ('build.zip','zoom.png','board.png','phone.png','council.md'))
        items[-1]=items[-1].replace('</article>',f'<p><a href="{key}.build.zip">Playable build &amp; council</a> &nbsp; <a href="{key}.council.md">Review</a> &nbsp; <a href="{key}.phone.png">Phone</a></p><a href="{key}.zoom.png"><img loading="lazy" src="{key}.zoom.png" alt="Atlas detail"></a><a href="{key}.board.png"><img loading="lazy" src="{key}.board.png" alt="3D game detail"></a></article>')
# A later presentation can coexist with the frozen numbered reviews.
if (base/'world-build.json').exists():
    with zipfile.ZipFile(f('build.zip')) as sealed:
        for name,field in [('Sandfront-Atlas.html','atlas'),('Sandfront-3D.html','game')]:
            assert hashlib.sha256(sealed.read(name)).hexdigest()==meta[field]
else:
    assert sha(base.parent/'Sandfront-Atlas.html')==meta['atlas']
    assert sha(base.parent/'Sandfront-3D.html')==meta['game']
    shutil.copyfile(f('png'),base/'comparison-print.png')
page=history/'index.html'
page.write_text("""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sandfront · Map editions</title>
<style>*{box-sizing:border-box}body{margin:0;background:#102420;color:#f7efd8;font:16px/1.5 system-ui}main,nav{max-width:1100px;margin:auto;padding:0 18px}header{position:sticky;top:0;background:#1e372f;border-bottom:1px solid #7b704d}nav{display:flex;align-items:center;padding-block:10px;gap:6px;flex-wrap:wrap}b{letter-spacing:2px;margin-right:auto}h2{color:#f6ca78;margin-bottom:0}a{color:#ffdd9d;text-underline-offset:4px}nav a{padding:5px 12px;border-radius:3px;background:#2d4b40;text-decoration:none}nav a:hover,nav a:focus{background:#f8cc75;color:#152620}article{scroll-margin-top:100px;padding:12px 0 26px;border-bottom:1px solid #506558}img{width:100%;display:block;border:1px solid #6a7058}p{max-width:80ch}</style><header><nav><b>SANDFRONT &nbsp; / &nbsp; MAP EDITIONS</b>"""+''.join(f'<a href="#r{i}">{i}</a>' for i in range(1,len(titles)+1))+'</nav></header><main>'+''.join(items)+'</main></html>',encoding='utf8')
out=base.parent/'Sandfront-Rounds.zip'
with zipfile.ZipFile(out,'w',zipfile.ZIP_STORED) as archive:
    for file in [page,*files]:archive.write(file,'Sandfront-Rounds/'+file.name)
with zipfile.ZipFile(out) as archive:assert archive.testzip() is None
print('PASS',len(images),'distinct full map pairs, source snapshots, ordered reviews and current builds',out.stat().st_size)
