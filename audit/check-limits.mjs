// A sentence of the guides that says something is left out or chosen by the program has a line in
// limits.csv, and an order the computer never gives has a line in computer-orders.csv.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'

const at=name=>new URL(name,import.meta.url)
const read=name=>readFileSync(at(name),'utf8')
const rows=(name,n)=>read(name).trim().split('\n').slice(1).map(l=>{
  const cells=l.split(',')
  return [...cells.slice(0,n-1),cells.slice(n-1).join(',')]
})
const words=/\b(omitted|not (built|offered|modelled|simulated)|outside the model|does not resolve|simplif\w+|are (automatic|automated)|automatic nearby|conservative(ly)?|estimated?s|engine chooses|computer (assigns|chooses)|limits flights|do not leave the map)\b/i

test('every limit named in a guide has a kind, a case and a reason',()=>{
  const guides=readdirSync(at('..')).filter(f=>/-GAME\.md$|^COMBINED\.md$/.test(f)&&f!=='AGENT_PLAY.md')
  const said=guides.flatMap(f=>read('../'+f).split('\n').flatMap(l=>l.split(/(?<=[.:;]) /))
    .filter(s=>words.test(s)&&!/^The computer players made|^The (\[first )?automated/.test(s)).map(s=>[f,s]))
  const listed=rows('limits.csv',5)
  for(const [f,s] of said)assert.ok(listed.some(r=>r[0]===f&&s.includes(r[1])),`${f}: ${s}`)
  for(const [f,part,kind,rule,reason] of listed){
    assert.ok(said.some(x=>x[0]===f&&x[1].includes(part)),`${f}: ${part}`)
    assert.ok(['choice','optional','open','heading'].includes(kind),part)
    assert.ok(reason,part)
    if(kind==='choice'||kind==='optional')assert.match(rule,/^\d+\.\d+$/,part)
  }
})

test('the computer gives every order of the engine, or the list says why not',()=>{
  const body=read('../crates/cna-game/src/order.rs').split('pub enum Order {')[1].split('\n}')[0]
  const orders=[...body.matchAll(/^    ([A-Z]\w+)/gm)].map(m=>m[1].replace(/(?<!^)[A-Z]/g,c=>'-'+c).toLowerCase())
  const source=read('../land-orders.js')
  const given=k=>source.includes(`'${k}'`)||!k.includes('-')&&new RegExp(`[{,(]${k}[:,}]`).test(source)
  assert.deepEqual(orders.filter(k=>!given(k)).sort(),rows('computer-orders.csv',2).map(r=>r[0]).sort())
})
