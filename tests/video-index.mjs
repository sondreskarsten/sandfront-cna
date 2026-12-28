// Check the public evidence links without distributing the source transcript.
// This is a structural check. The referenced controls run in their own suites.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'

const dir = new URL('../audit/video-examples/',import.meta.url)
const sources = new Map()
function read(path){
  if(!sources.has(path))sources.set(path,readFileSync(new URL(path,dir),'utf8').replaceAll('\r',''))
  return sources.get(path)
}

const index=read('coverage.md')
const heading=index.split('## 0:00 onward')[0]
const native=read('native-cases.md')
const rows=index.split('\n').filter(s=>s.startsWith('| ['))
const codeWords=s=>Array.from(s.matchAll(/`(\w+)`/g),m=>m[1])
const ground=codeWords(heading.split('Rust controls use')[1].split('Air controls in')[0])
const air=codeWords(heading.split('Air controls in')[1])

test('Video index | timestamps and group counts agree with the published summary',()=>{
  // Keep categories with zero observations in the comparison. Every row
  // still needs the correct evidence link and every claimed count must match.
  const groups=new Map(['Native scenario','Controlled','Table or calculation','Partial','Open'].map(kind=>[kind,0]))
  let previous=0
  for(const row of rows){
    const [link,kind,proof,description]=row.split(' | ')
    const match=/^\| \[(\d+):(\d\d):(\d\d)\]\(https:\/\/www\.youtube\.com\/watch\?v=1FnyNfSdzEE&t=(\d+)s\)$/.exec(link)
    assert.ok(match,link)
    const [,h,m,s,t]=match.map(Number)
    assert.equal(h*3600+m*60+s,t,link)
    assert.ok(m<60&&s<60&&previous<=t&&t<=7*3600+5*60+13,link)
    previous=t
    groups.set(kind,(groups.get(kind)??0)+1)
    assert.ok(description?.trim(),row)
    assert.equal(proof.includes(']('),kind!=='Open',row)
  }
  assert.equal(rows.length,453)
  const summary=new Map(Array.from(heading.matchAll(/^\| ([^|]+) \| (\d+) \|/gm),m=>[m[1],Number(m[2])]))
  assert.deepEqual(groups,summary)
})

test('Video index | linked checks, test numbers and native case names still exist',()=>{
  const cases=new Map()
  for(const [,n,file,name] of native.matchAll(/^## Case (\d+)\n\n\[.*?\]\((.*?)\) · `(\w+)`/gm)){
    assert.ok(!cases.has(n),'duplicate case '+n)
    assert.ok(read(file).includes('fn '+name+'('),name)
    cases.set(n,file)
  }
  assert.equal(cases.size,84)
  for(const row of rows){
    const proof=row.split(' | ')[2]
    for(const [label,title,link] of proof.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)){
      const [file,anchor]=link.split('#')
      const source=read(file)
      const number=Number(title.split(' ').at(-1))
      if(anchor){
        assert.equal(file,'native-cases.md',label)
        assert.ok(cases.has(anchor.replace(/^case-/,'')),label)
      }else if(file.endsWith('.rs')){
        const name=(title.startsWith('air probes')?air:ground)[number-1]
        assert.ok(name&&source.includes('fn '+name+'('),label+' '+name)
      }else if(file.endsWith('.mjs')&&Number.isInteger(number)){
        const tests=source.match(/^test\(/gm)
        assert.ok(number>0&&number<=tests?.length,label)
      }
    }
  }
})
