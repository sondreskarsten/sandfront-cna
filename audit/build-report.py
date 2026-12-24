"""Build the offline comparison from the reviewed ledgers and cue times. No network access."""
from pathlib import Path
import hashlib, csv, re, json, collections, bisect
here=Path(__file__).resolve().parent
root=here.parent
def read(path):return path.read_text(encoding='utf-8-sig')
meta=json.loads(read(here/'coverage.json'))
timing=json.loads(read(here/'timing.json'))
cue=timing['stamp']
def sec(t):
    h,m,s=map(int,t.split(':'))
    assert 0<=m<60 and 0<=s<60
    return 3600*h+m*60+s
assert len(cue)==meta['count']==3320 and cue==sorted(cue)
assert cue[0]==sec(meta['first']) and cue[-1]==sec(meta['last'])<meta['duration']==25513
assert max(y-x for x,y in zip(cue,cue[1:]))==meta['maxGap']
assert meta['video']==timing['video']=='1FnyNfSdzEE'
chap=meta['chapters']
assert len(chap)==17 and sum(x['words'] for x in chap)==83624
end=0
for ch in chap:
    i,j=ch['lines']
    assert i==end+1 and sec(ch['first'])==cue[i-1] and sec(ch['last'])==cue[j-1]
    end=j
assert end==len(cue)
vid='https://www.youtube.com/watch?v='+meta['video']
head=['track','timestamp','seconds','cue','video','chapter','section','result','claim','evidence','ledger']
records=[]
spans={'opening':[(1,999)],'organization':[(1000,1800)],'air':[(1801,2136),(3031,3320)],'land':[(2137,3030)],'creator-corrections':[]}
assert sorted(n for spans_ in spans.values() for lo,hi in spans_ for n in range(lo,hi+1))==list(range(1,3321))
words={'Match','Conflict','Partial','Missing','Unclear','Context'}
shortcuts={'A':'air-game.js','T':'test-air-game.mjs','C':'campaign.js','L':'logistics-game.js','R':'raids-game.js'}
for name,ranges in spans.items():
    section='Creator’s corrections'
    for line in read(here/(name+'.md')).splitlines():
        if line.startswith('## '):section=line[3:]
        if not line.startswith('|') or re.match(r'^\|\s*(?:Time|--|:--)',line):continue
        columns=[col.strip() for col in line.strip().strip('|').split('|')]
        assert len(columns)==4,line
        timestamp,claim,status,evidence=columns
        assert status in words and claim and evidence,line
        time=sec(timestamp)
        assert 0<=time<meta['duration']
        idx=bisect.bisect_right(cue,time)
        ch=next(ch for ch in chap if ch['lines'][0]<=idx<=ch['lines'][1])
        if ranges:
            assert cue[idx-1]==time and any(lo<=idx<=hi for lo,hi in ranges), (name,line)
        if name=='air':
            evidence=re.sub(r'\b([ATCLR]):(?=\d)',lambda m:shortcuts[m[1]]+':',evidence)
        clean=lambda s:s.replace(chr(96),'').replace('**','')
        records.append(dict(zip(head,['Video' if ranges else 'Correction',timestamp,time,idx if ranges else '',vid+'&t='+str(time)+'s',ch['name'],section,status,clean(claim),clean(evidence),name+'.md'])))
records.sort(key=lambda row:(row['track']!='Video',row['seconds']))
assert len(records)==len({(r['track'],r['timestamp'],r['claim']) for r in records})
with (root/'audit.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.DictWriter(f,head)
    writer.writeheader()
    writer.writerows(records)
for scope in ['Video','Correction']:
    group=[r for r in records if r['track']==scope]
    print(scope,len(group),dict(collections.Counter(r['result'] for r in group)))
for ch in chap:
    ch['entries']=sum(1 for r in records if r['track']=='Video' and r['chapter']==ch['name'])
    assert ch['entries']>0,ch['name']
    print(ch['lines'],ch['name'],ch['entries'])
# Embed small line excerpts only from Sandfront code and the licensed native engine.
native=here/'native'/'crates'
sources={}
def source(key):
    if key.startswith('crates/'):p=here/'native'/key
    elif key.startswith('rules/'):p=native/'cna-rules'/'src'/key[6:]
    elif key.endswith('.rs'):
        p=native/'cna-game'/'src'/key
        if not p.is_file():p=native/'cna-rules'/'src'/key
    else:p=root/key
    if not p.is_file() or not p.resolve().is_relative_to(root) or p.suffix not in ['.rs','.js','.ts','.mjs','.svelte'] or p.stat().st_size>1500000:return
    if p not in sources:sources[p]=read(p).splitlines()
    return p,sources[p]
excerpts={}
pattern=r'(?<![\w/.-])((?:[\w-]+/)*[\w-]+\.(?:rs|m?js|ts|svelte))(?::| lines? )(\d+)(?:[–-](\d+))?'
for rec in records:
    rec['code']=[]
    for m in re.finditer(pattern,rec['evidence']):
        key,first,last=m.groups()
        start=int(first)
        if last and len(last)<len(first):last=first[:-len(last)]+last
        stop=int(last or first)
        match=source(key)
        if not match:continue
        p,lines=match
        if not 1<=start<=len(lines):continue
        mark=m[0]
        lo=max(1,start-2)
        hi=min(len(lines),max(stop,start+3)+2,start+22)
        excerpt='\n'.join(f'{i:>4}   {lines[i-1]}' for i in range(lo,hi+1))
        excerpts[mark]=[p.relative_to(root).as_posix(),excerpt]
        if mark not in rec['code']:rec['code'].append(mark)
print('Rows with embedded source excerpts',sum(bool(r['code']) for r in records))
def dump(o):return json.dumps(o,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
template=read(here/'report-template.html')
licenses='\n\n'.join(dict.fromkeys(read(p) for p in [here/'native'/'LICENSE',root/'land'/'LICENSE']))
html=template.replace('/*DATA*/',dump(dict(meta=meta,rows=records,excerpts=excerpts,license=licenses)))
(root/'audit.html').write_text(html,encoding='utf-8')
